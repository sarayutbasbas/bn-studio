import {refineEdges} from "./MaskEdges";
import {loadBrush} from "./PeopleBrush";

function ramp(x:number){
  const u=Math.max(0,Math.min(1,x));
  return u*u*(3-2*u);
}

// Saliency locates the subject. Class probabilities and a separate point-guided
// segmentation decide which pixels belong to it, including gaps between arms.
export async function preciseSubject(image:ImageBitmap,mask:{scene?:{alpha:Uint8ClampedArray;w:number;h:number};alpha:Uint8ClampedArray;w:number;h:number},signal:AbortSignal){
  const {alpha,w,h}=mask;
  const canvas=document.createElement("canvas");
  canvas.width=w; canvas.height=h;
  const ctx=canvas.getContext("2d")!;
  ctx.drawImage(image,0,0,w,h);
  const {ImageSegmenter,FilesetResolver,PoseLandmarker}=await import("@mediapipe/tasks-vision");
  const wasm=await FilesetResolver.forVisionTasks("/vision");
  signal.throwIfAborted();
  const model=await ImageSegmenter.createFromOptions(wasm,{
    baseOptions:{modelAssetPath:"/hair.tflite"},outputConfidenceMasks:true,outputCategoryMask:false
  });
  const human=new Float32Array(w*h);
  let mass=0,overlap=0,skin=0;
  try{
    signal.throwIfAborted();
    model.segment(canvas,result=>{
      const layers=result.confidenceMasks!;
      const [hair,body,face,clothes]=layers.slice(1,5).map(m=>m.getAsFloat32Array());
      const {width,height}=layers[0];
      for(let i=0;i<alpha.length;i++){
        const j=Math.floor((Math.floor(i/w)+.5)*height/h)*width+Math.floor((i%w+.5)*width/w);
        const a=alpha[i]/255;
        human[i]=Math.min(1,hair[j]+body[j]+face[j]+clothes[j]);
        mass+=a;
        overlap+=a*human[i];
        skin+=a*(face[j]+body[j]);
      }
    });
  }finally{model.close()}
  const portrait=overlap>mass*.48||(skin>mass*.012&&overlap>mass*.16);
  // Prefer interior seeds over thin structures or the centre of a hollow object.
  let seed=0,best=-1;
  const r=Math.max(1,Math.round(Math.min(w,h)*.025));
  for(let i=0;i<alpha.length;i++){
    const x=i%w,y=Math.floor(i/w);
    if(alpha[i]<80)continue;
    const center=1-.65*((x/w-.5)**2+(y/h-.46)**2);
    const interior=x>=r&&x<w-r&&y>=r&&y<h-r?
      Math.min(alpha[i-r],alpha[i+r],alpha[i-r*w],alpha[i+r*w]):0;
    const score=(alpha[i]+interior)*center*(portrait?human[i]:1);
    if(score>best){best=score;seed=i}
  }
  signal.throwIfAborted();
  const brush=await loadBrush();
  const object=new Float32Array(w*h);
  let agreement=0;
  try{
    signal.throwIfAborted();
    brush.segment(canvas,{keypoint:{x:(seed%w+.5)/w,y:(Math.floor(seed/w)+.5)/h}},result=>{
      const layer=result.confidenceMasks!.at(-1)!;
      const data=layer.getAsFloat32Array();
      for(let i=0;i<alpha.length;i++){
        object[i]=data[Math.floor((Math.floor(i/w)+.5)*layer.height/h)*layer.width+Math.floor((i%w+.5)*layer.width/w)];
        agreement+=object[i]*alpha[i]/255;
      }
    });
  }finally{brush.close()}
  const poseMap=new Float32Array(w*h);
  let bestPose=0;
  if(portrait){
    signal.throwIfAborted();
    const pose=await PoseLandmarker.createFromOptions(wasm,{
      baseOptions:{modelAssetPath:"/pose.task"},numPoses:4,outputSegmentationMasks:true,
      minPoseDetectionConfidence:.3,minPosePresenceConfidence:.3
    });
    try{
      signal.throwIfAborted();
      pose.detect(canvas,result=>{
        for(const layer of result.segmentationMasks??[]){
          const data=layer.getAsFloat32Array();
          const score=new Float32Array(w*h);
          let support=0;
          for(let i=0;i<score.length;i++){
            score[i]=data[Math.floor((Math.floor(i/w)+.5)*layer.height/h)*layer.width+Math.floor((i%w+.5)*layer.width/w)];
            support+=score[i]*alpha[i]/255*(.5+human[i]);
          }
          if(support>bestPose){bestPose=support;poseMap.set(score)}
        }
      });
    }finally{pose.close()}
  }
  const reliable=agreement>(portrait?overlap:mass)*.4;
  const out=new Uint8ClampedArray(w*h);
  for(let i=0;i<out.length;i++){
    const a=alpha[i]/255,p=human[i],o=object[i];
    // Require person evidence even where the salient region includes furniture.
    const scene=mask.scene;
    const person=scene?scene.alpha[Math.floor((Math.floor(i/w)+.5)*scene.h/h)*scene.w+Math.floor((i%w+.5)*scene.w/w)]/255:1;
    const confidence=portrait?
      Math.max(ramp((p-.22)/.5)*(reliable?ramp((o+.55*p-.36)/.53):1),
        ramp((poseMap[i]+.32*p-.34)/.6)*ramp((.32*person+.85*p+.42*o-.46)/.64)):
      reliable?ramp((o-.16)/.63):1;
    out[i]=255*ramp((a-.08)/.57)*confidence;
  }
  if(!out.some(v=>v>127))throw Error("แยกตัวแบบไม่ได้ ลองเลือกด้วยแปรง");
  return {w,h,portrait,alpha:refineEdges(out,ctx.getImageData(0,0,w,h).data,w,h)};
}
