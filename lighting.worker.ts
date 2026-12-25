import {faceLightMap} from "./FaceLight";

self.onmessage=({data})=>{
  const {image,args}=data;
  try {
      const result=faceLightMap(args.faces,args.edges,image);
      self.postMessage(result,{transfer:[result.pixels.buffer]});
  }catch(err){
    self.postMessage({error:String(err)});
  }finally{image.close()}
};
