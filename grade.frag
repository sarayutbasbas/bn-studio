#version 300 es
precision highp float;
precision highp sampler2D;
precision highp sampler3D;
// Large indexed arrays use a separate WebGL2 block on mobile GPUs.
// Keep this std140 vec4 order in sync with the offsets in engine.ts.
layout(std140) uniform EditVectors {
  vec4 faceBoxes[10];
  vec4 ambientField[10];
  vec4 eyeData[40];
  vec4 chinData[10];
  vec4 faceLevels[3];
  vec4 warpDabs[48];
  vec4 filmA,filmB;
  vec4 proTransform,proSelection,proWidth,proAdjust;
  vec4 proKnots[8];
};
in vec2 uv;
out vec4 result;
uniform sampler2D photo, curves, mask,surfaceTex;
uniform sampler2D surfaceMask;
uniform float useSurface,surfaceOpacity,surfaceSoft,surfaceLight,surfaceContrast,surfaceHue,surfaceTemp,surfaceTint,surfaceSat;
uniform float surfaceRotation,surfaceAspect,surfaceX,surfaceY,surfaceScale,surfaceFlipX,surfaceFlipY;
uniform sampler3D cube;
uniform vec3 lutLow,lutHigh;
uniform highp sampler2D depthTex;
uniform mat3 depthUV;
uniform float hasDepth,lensNear,lensFar,lensManual,lensShape;

uniform float mixPreview,blurFilter,blurAngle;
uniform float tiltV,tiltH,projection,stretch,scaleDelta,shiftX,shiftY;
uniform float softLight,exposure,contrast,high,shadow,white,black,temp,tint,vib,sat,clarity,textureAmt,sharp,noise,blur,grain,vignette,midpoint,feather,haze,blend,balance,intensity,size,mono,overlay,localPass,opacity,invert,distortion,glow;
uniform float grainSize,roughness,glowStyle,glowRange,spread;
float speck(vec2 p){
 vec3 v=fract(p.xyx*vec3(.1031,.1030,.0973));
 v+=dot(v,v.yzx+33.33);
 return fract((v.x+v.y)*v.z)-.5;
}
uniform vec2 gradeFlags;
uniform float wheelLX,wheelLY,wheelLV,wheelMX,wheelMY,wheelMV;
uniform float wheelGX,wheelGY,wheelGV,wheelOX,wheelOY,wheelOV,recoverLights;
vec3 wheelColor(float x,float y,float v){
  vec3 tint=vec3(x,-.5*x+.8660254*y,-.5*x-.8660254*y);
  return (tint-dot(tint,vec3(.2126,.7152,.0722))+v)*.01;
}
uniform vec3 mixer[8], grade[4];
uniform vec2 scale;
float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
// CineDesk grade.py, SDR Rec.709. K-means centroids computed once from the two references.
#define matchLight filmA.x
#define matchColor filmA.y
#define skinRange filmA.z
#define rollStart filmA.w
#define haloRadius filmB.x
#define haloThreshold filmB.y
#define grainFrame filmB.z
#define grainMotion filmB.w
uniform float cm105;
uniform vec4 matchGuard;
uniform vec3 matchMix,matchLevels;
uniform vec4 matchZone[3], filmControls, matchAnchors;
uniform float preExposure,preLift,preSkin,cineLift, cineSkin, cineAmber, cineOlive, cineToe;
float skinWeight(vec3 x){
  float d=x.r-x.b;
  float h=(x.g-x.b-.42*d)/.065;
  return clamp((d-.012)*12.,0.,1.)*exp(-h*h)*clamp((.95-x.r)*6.,0.,1.);
}
vec3 baseGrade(vec3 x,float lift,float skin){
  x+=lift*.01*4.*x*(1.-x);
  if(skin>0.){
    float y=lum(x);
    x=clamp(x+skinWeight(x)*skin*.01*(.045*4.*y*(1.-y)+vec3(.008,.002,-.004)-.09*(x-y)),0.,1.);
  }
  return x;
}
vec3 filmGrade(vec3 x){
  x=baseGrade(x,cineLift,cineSkin);
  if(max(cineAmber,cineOlive)<=0.)return x;
  bool amber=cineAmber>=cineOlive;
  float strength=max(cineAmber,cineOlive)*.01;
  float y=lum(x);
  vec3 z=x+max(0.,x.g-max(x.r,x.b))*(amber?vec3(.87,-.27,-.14):vec3(.36,-.08,-.26))+max(0.,x.b-x.r)*vec3(0.,.16,-.12);
  const vec3 a[8]=vec3[8](vec3(0.04657897,0.03516174,0.02862993),
    vec3(0.10003706,0.08334219,0.06276765),
    vec3(0.14249626,0.14192573,0.11715214),
    vec3(0.33686275,0.21189542,0.10416122),
    vec3(0.19302663,0.25400931,0.24460975),
    vec3(0.50515464,0.37197853,0.23626889),
    vec3(0.68492951,0.54886296,0.40590936),
    vec3(0.87258927,0.83971019,0.79497441));
  const vec3 o[8]=vec3[8](vec3(0.07477865,0.11346740,0.09363372),
    vec3(0.14015274,0.19882255,0.11749661),
    vec3(0.22553446,0.29899084,0.09015182),
    vec3(0.29078545,0.32079791,0.27220900),
    vec3(0.39874756,0.42120932,0.09586285),
    vec3(0.48014706,0.51195534,0.50159995),
    vec3(0.62627403,0.64408268,0.61269083),
    vec3(0.80939180,0.77410339,0.68565276));
  vec3 tint=vec3(0.);
  float total=0.;
  for(int j=0;j<8;j++){
    vec3 p=amber?a[j]:o[j];
    float w=exp(-9.*dot(z-p,z-p));
    tint+=w*(p-lum(p));
    total+=w;
  }
  vec3 splitTone=mix(vec3(-.037,.006,.022),vec3(.071,.023,-.065),y);
  vec3 result=y+(z-y)*(amber?.94:.90)+(tint/total*.36+splitTone)*4.*y*(1.-y);
  x=clamp(mix(x,result,strength*(1.-.64*skinWeight(x))),0.,1.);
  return clamp(x+strength*(x*(1.-x)*((.62-.36*clamp(cineToe/15.,0.,1.))*(2.*x-1.)-(amber?.064:.012))+.009*(1.-x)),0.,1.);
}

vec3 hue(float h){return clamp(abs(fract(h+vec3(0.,.6666667,.3333333))*6.-3.)-1.,0.,1.);}
// Profile IDs and ranges are shared with AdvancedColor.tsx. Inputs are decoded RGB.
float decodeProfile(float x, int mode){
  x=max(x,0.);
  if(mode==1){ // S-Log3
    float code=x*1023.;
    return code>=171.2102946929 ? pow(10.,(code-420.)/261.5)*.19-.01 : (code-95.)*.01125/76.2102946929;
  }
  if(mode==2){ // Apple Log
    return x>=.208555315 ? exp2((x-.69336945)/.08550479)-.00964052 : sqrt(x/47.28711236)-.05641088;
  }
  if(mode==3){ // Canon Log (original), scene reflectance
    float v=x-.12512248;
    return sign(v)*.9*(pow(10.,abs(v)/.45310179)-1.)/10.1596;
  }
  if(mode==4) return (x<=.5?4.*x*x:exp((x-.55991073)/.17883277)+.28466892)/3.17955;
  if(mode==5) return x<.081?x/4.5:pow((x+.099)/1.099,1./.45);
  return x<=.04045?x/12.92:pow((x+.055)/1.055,2.4);
}
float encodeSDR(float x){
  x=max(x,0.);
  if(proTransform.z>.5)return x<=.0031308?12.92*x:1.055*pow(x,1./2.4)-.055;
  return x<.018?4.5*x:1.099*pow(x,.45)-.099;
}
vec3 inputTransform(vec3 x){
  int mode=int(proTransform.x);
  if(proTransform.w>.5)x=(x*876.+64.)/1023.;
  vec3 rgb=vec3(decodeProfile(x.r,mode),decodeProfile(x.g,mode),decodeProfile(x.b,mode));
  // D65 linear RGB to Rec.709, GLSL matrices are column-major.
  if(proTransform.y==1.)rgb=mat3(1.660491,-.124550,-.018151,-.587641,1.132900,-.100579,-.072850,-.008350,1.118730)*rgb;
  if(proTransform.y==2.||proTransform.y==4.){
    vec3 xyz=mat3(.59908392,.21507582,-.03206585,.24892552,.88506850,-.02765839,.10244649,-.10014432,1.14878199)*rgb;
    if(proTransform.y==4.)xyz=mat3(.70648271,.27097967,-.00967785,.12880105,.78660641,.00460004,.11517216,-.05758608,1.09413556)*rgb;
    rgb=mat3(3.240970,-.969244,.055630,-1.537383,1.875968,-.203977,-.498611,.041555,1.056972)*xyz;
  }
  if(proTransform.y==3.)rgb=mat3(1.22494,-.042057,-.019638,-.22494,1.042057,-.078636,0.,0.,1.098274)*rgb;
  float peak=max(rgb.r,max(rgb.g,rgb.b));
  if(mode<=4 && peak>.65)rgb*=(1.-.1225/(peak-.30))/peak;
  return vec3(encodeSDR(rgb.r),encodeSDR(rgb.g),encodeSDR(rgb.b));
}
float band(float dist,float width){
  return 1.-smoothstep(width*.55,width+.0001,dist);
}
vec3 secondaryGrade(vec3 c){
  float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b)),d=mx-mn;
  float h=d<.00001?0.:fract((mx==c.r?(c.g-c.b)/d:mx==c.g?2.+(c.b-c.r)/d:4.+(c.r-c.g)/d)/6.);
  float l=.5*(mx+mn), s=d/max(.00001,1.-abs(2.*l-1.));
  float a=0.;
  if(proAdjust.w>0.){
    float delta=abs(fract(h-proSelection.x+.5)-.5);
    a=band(delta,proWidth.x)*band(abs(s-proSelection.y),proWidth.y)*band(abs(l-proSelection.z),proWidth.z);
    if(proSelection.y>.03)a*=smoothstep(.0,.035,d);
    else a=band(abs(s-proSelection.y),proWidth.y)*band(abs(l-proSelection.z),proWidth.z);
  }
  if(proAdjust.w>1.5)return mix(c,vec3(1.,.08,.41),.58*a);
  vec3 corrections=proAdjust.xyz*a;
  float satByLight=0.;
  if(proSelection.w>0.){
    float u=h*8.,v=lum(c)*7.;
    int i=int(floor(u))%8,j=min(6,int(floor(v)));
    corrections+=mix(proKnots[i].xyz,proKnots[(i+1)%8].xyz,smoothstep(0.,1.,fract(u)))*smoothstep(0.,.05,d);
    satByLight=mix(proKnots[j].w,proKnots[j+1].w,smoothstep(0.,1.,v-float(j)));
  }
  h+=corrections.x/360.;
  l=clamp(l+corrections.z*.005,0.,1.);
  s=clamp(s*(1.+corrections.y*.01)*(1.+satByLight*.01),0.,1.);
  return l+(hue(h)-.5)*(1.-abs(2.*l-1.))*s;
}
vec3 sampleBlur(vec2 p,float r){
vec2 d=r/vec2(textureSize(photo,0));
return (texture(photo,p+d).rgb+texture(photo,p-d).rgb+texture(photo,p+vec2(d.x,-d.y)).rgb+texture(photo,p+vec2(-d.x,d.y)).rgb)*.25;
}
uniform vec2 features[8],mouth[40];
uniform vec3 lipTint,irisTint,toneTint,hairTint;
uniform vec2 irises[8];
uniform sampler2D hairTex,skinBase,skinPaint,lipPaint,hairPaint;
uniform float hasSkinOutline,skinOverlay;
uniform float faceWidth,cheeks,jawAngle,eyeSpace,eyeDetail,lipHeight,lipWidth,noseSize,tipLift;
uniform float teeth,toneAmount,irisAmount,hairAmount;
uniform float slimFace,noseLift,lipAmount;
// Filter the continuous selection once, without accumulating brush stamps.
vec2 brushCorrection(sampler2D layer){
  ivec2 sizePx=textureSize(layer,0);
  if(sizePx.x==1 && sizePx.y==1)return vec2(0.);
  vec2 d=.55/vec2(sizePx);
  vec2 a=(texture(layer,uv+d).ra+texture(layer,uv-d).ra+
          texture(layer,uv+vec2(d.x,-d.y)).ra+texture(layer,uv+vec2(-d.x,d.y)).ra)*.25;
  return a;
}
float correctedArea(sampler2D layer, float base){
  vec2 a=brushCorrection(layer);
  return clamp(base*(1.-a.y)+a.x,0.,1.);
}
// Feather inward only. Inner landmarks can cross the outer contour.
vec2 mouthCoverage(vec2 p,vec2 dims,float fw){
  bool inside=false,opening=false;
  float edge=fw;
  for(int i=0;i<40;i++){
    vec2 a=(mouth[i]-p)*dims;
    vec2 b=(mouth[i==19?0:(i==39?20:i+1)]-p)*dims;
    vec2 v=b-a;
    edge=min(edge,length(a-v*clamp(dot(a,v)/max(dot(v,v),.00001),0.,1.)));
    if((a.y>0.)!=(b.y>0.) && a.x-v.x*a.y/v.y>0.){
      if(i<20)inside=!inside;
      else opening=!opening;
    }
  }
  float feather=max(.7,fw*.006);
  return vec2(inside && !opening?1.:0.,inside && opening?1.:0.)*smoothstep(0.,feather,edge);
}
uniform vec4 bones[8];
uniform float poreSmooth,shineCut,evenSkin,eyeClarity,underEye,faceFill,faceSide,faceUp;
uniform float chin,eyes,lips,skin,warmth,smoothSkin,arms,legs;
float fall(vec2 d,float r){return 1.-smoothstep(.1,1.,length(d)/max(.01,r));}
vec2 sculpt(vec2 p,vec2 dims){
vec2 pixel=p*dims;
float width=length((features[4]-features[5])*dims);
if(width>1.){
vec2 jaw=features[0]*dims;
vec2 axis=normalize(jaw-features[6]*dims);
vec2 across=vec2(axis.y,-axis.x);
vec2 cheek=(pixel-jaw)/width;
float side=dot(cheek,across);
float jawMask=exp(-12.25*(dot(cheek,axis)+.32)*(dot(cheek,axis)+.32))*(1.-smoothstep(.46,.73,abs(side)));
pixel+=across*side*width*slimFace*.00155*jawMask;
float vertical=dot(cheek,axis);
float lateral=1.-smoothstep(.46,.76,abs(side));
float cheekZone=fall(vec2(abs(side)-.39,vertical+.49),.29);
float corner=fall(vec2(abs(side)-.34,vertical+.20),.26);
pixel+=across*side*width*.00145*(cheeks*cheekZone+jawAngle*corner-faceWidth*lateral*fall(vec2(0.,vertical+.59),.97));
vec2 nose=(pixel-features[7]*dims)/width;
float bridge=dot(nose,across);
pixel-=nose*width*noseSize*.0029*fall(nose,.24);
pixel+=axis*width*tipLift*.00055*fall(nose,.18);
pixel+=across*bridge*width*noseLift*.0025*fall(nose,.21);
pixel+=axis*width*noseLift*.00025*fall(nose,.14);
pixel-=axis*chin*width*.0013*fall(pixel-jaw,width*.4);
for(int i=1;i<=3;i++){
vec2 d=pixel-features[i]*dims;
if(i==3){
  pixel-=(axis*dot(d,axis)*lipHeight+across*dot(d,across)*lipWidth)*.0036*fall(d,width*.36);
}else{
  pixel-=across*sign(dot((features[i]-features[7])*dims,across))*eyeSpace*.00052*width*fall(d,width*.24);
}
pixel-=d*(i==3?lips:eyes)*.0036*fall(d,width*(i==3?.32:.215));
}
}
if(arms+legs>0.)for(int i=0;i<8;i++){
vec2 start=bones[i].xy*dims;
vec2 line=bones[i].zw*dims-start;
float len=length(line);
if(len<2.)continue;
float t=clamp(dot(pixel-start,line)/(len*len),0.,1.);
vec2 d=pixel-start-line*t;
pixel+=d*fall(d,len*(i<4?.44:.52))*smoothstep(0.,.18,min(t,1.-t))*(i<4?arms:legs)*.004;
}
return pixel/dims;
}

vec2 sceneAt(vec2 p){
 return textureLod(depthTex,(depthUV*vec3(p,1.)).xy,0.).rg;
}
uniform float lampX,lampY,lampPower,lampDistance,lampShadow;
// Depth is relative, with zero at the camera-facing end of the range.
float heightAt(vec2 p){
  vec2 z=sceneAt(p);
  return .58*(1.-z.r)+.055*smoothstep(.15,.85,z.g);
}
uniform highp sampler2D faceAtlas;
uniform float lampNeutralize,lampAmbient,lampCatch,lampContact,lampScatter,flashScatter;
// Approximate short-range diffusion in screen space. Transfer more red
// than blue across a shading boundary while retaining the original detail.
vec3 skinDiffusion(vec3 albedo,float center,float surround,float amount){
  float mid=smoothstep(.08,.32,center)*(1.-smoothstep(.72,.98,center));
  float pigment=1.-smoothstep(.12,.28,albedo.r-albedo.g);
  float transport=clamp(surround-center,-.12,.15);
  return amount*mid*pigment*(vec3(1.,.59,.32)*transport*1.9
    +vec3(.065,.031,.016)*(1.-center));
}
float eyeGlint(vec2 tile,vec3 L,int index){
  vec4 iris=eyeData[index];
  if(iris.w<=0. || iris.z<.001)return 0.;
  vec2 q=(tile-iris.xy)/iris.z;
  if(dot(q,q)>1.)return 0.;
  vec4 lids=eyeData[index+1];
  vec2 axis=lids.zw-lids.xy;
  float h=dot(tile-lids.xy,axis)/max(dot(axis,axis),.000001);
  float visible=smoothstep(.04,.23,min(h,1.-h));
  vec2 center=normalize(L+vec3(0.,0.,1.)).xy*.82;
  vec2 d=q-center;
  float r2=dot(d,d);
  return iris.w*visible*(.85*exp(-r2*46.)+.15*exp(-r2*10.));
}
uniform float faceCount;
vec4 faceSurface(vec2 tile,float row){
  vec2 st=clamp(tile,vec2(.003),vec2(.997));
  vec2 size=vec2(textureSize(faceAtlas,0));
  return textureLod(faceAtlas,vec2(st.x,(st.y+row)*size.x/size.y),0.);
}
uniform sampler2D lightPaint;
uniform float lightOverlay;
uniform float lampSkin,lampHighlights,lampTexture,lampTemp,lampSize;
uniform float flashSkinTone,flashHighlights,flashTexture,flashTemp,flashSize,flashOffset;
uniform float fillPower,fillX,fillY,rimPower,rimX,rimY;
vec3 lightTint(float t){
  return exp2(vec3(.36,.025,-.42)*t*.01);
}
// Operate on the lighting delta. With no light, leave the graded image alone.
vec3 finishLight(vec3 src,vec3 lit,vec2 p,float skin,float preserve,float highlights,float detail,float temp){
  vec3 delta=lit-src;
  float strength=clamp(lum(abs(delta))*9.,0.,1.);
  if(skin>.01 && strength>.001){
    float lip=smoothstep(.11,.25,src.r-src.g);
    float y=lum(src);
    vec3 chroma=src-y;
    vec3 natural=vec3(lum(lit))+chroma;
    lit=mix(lit,natural,skin*preserve*.01*(.72+.24*lip));
    lit=mix(lit,src,skin*lip*preserve*.005);
    if(detail>0.){
      vec2 dims=vec2(textureSize(photo,0));
      float radius=max(.8,min(dims.x,dims.y)*.0015);
      float raw=lum(textureLod(photo,p,0.).rgb);
      float fine=lum(sampleBlur(p,radius));
      float coarse=lum(sampleBlur(p,radius*3.5));
      float gate=(1.-smoothstep(.035,.12,abs(raw-coarse)))*(1.-lip);
      lit+=skin*gate*strength*detail*.01*(.42*(raw-fine)-.27*(fine-coarse));
    }
  }
  delta=(lit-src)*lightTint(temp);
  float peak=max(src.r,max(src.g,src.b));
  float shoulder=smoothstep(.56,.99,peak)*highlights*.01;
  delta-=max(delta,vec3(0.))*shoulder*.84;
  return src+delta;
}
vec3 portraitLight(vec2 p,vec3 color,out float coverage){
  coverage=0.;
  vec2 light=vec2(lampX,lampY);
  vec2 delta=(light-p)*vec2(surfaceAspect,1.);
  float distanceZ=.22+.46*lampDistance*.01;
  float falloff=.57/(.49+dot(delta,delta)+distanceZ*distanceZ);
  // Ambient light is retained. Only the added key light can be occluded.
  float keyGain=.85*falloff;
  float glint=0., contact=0., correction=0.;
  vec3 scatter=vec3(0.);
  float supplemental=0.,faceLevel=1.,skinConfidence=0.;
  vec2 src=(depthUV*vec3(p,1.)).xy;
  vec2 lamp=(depthUV*vec3(light,1.)).xy;
  for(int i=0;i<10;i++){
    if(float(i)>=faceCount)break;
    vec4 box=faceBoxes[i];
    vec2 tile=(src-box.xy)/box.zw;
    if(any(lessThan(tile,vec2(0.)))||any(greaterThan(tile,vec2(1.))))continue;
    vec4 surf=faceSurface(tile,float(i));
    if(surf.a<.02){
      // Short under-jaw penumbra only on visible body skin, oriented with the head.
      vec4 chin=chinData[i];
      vec2 rel=tile-chin.xy;
      float lateral=dot(rel,vec2(-chin.w,chin.z));
      float below=-dot(rel,chin.zw)+1.6*lateral*lateral;
      if(lampContact>0. && below>0. && below<.09 && abs(lateral)<.19){
        vec2 toward=(lamp-src)/box.zw;
        float overhead=max(0.,dot(toward,chin.zw)/max(.001,length(toward)));
        float neck=textureLod(hairTex,src,0.).a;
        contact=max(contact,neck*overhead*(1.-smoothstep(.09,.19,abs(lateral)))
          *smoothstep(0.,.018,below)*(1.-smoothstep(.02,.09,below)));
      }
      continue;
    }
    vec2 xy=surf.rg*2.-1.;
    vec3 normal=vec3(xy,sqrt(max(0.,1.-dot(xy,xy))));
    vec2 aim=(lamp-src)/box.zw;
    vec2 dir=aim/max(.0001,length(aim));
    // Convert mesh depth to the same units as the lamp (display heights).
    float scale=length(delta)/max(.0001,length(aim));
    float dz=max(.105,distanceZ-(surf.b-.5)*min(scale,2.));
    vec3 ray=vec3(dir*length(delta),dz);
    vec3 L=normalize(ray);
    float localFalloff=.57/(.49+dot(ray,ray));
    float facing=dot(normal,L);
    float blocked=0.;
    // Trace at most a fraction of a face width, never across people or scenery.
    float reach=min(.185,length(aim));
    float slope=dz/max(.001,length(delta));
    if(lampShadow>0.)for(int j=1;j<=12;j++){
      float t=reach*float(j)/12.;
      vec4 other=faceSurface(tile+dir*t,float(i));
      float gap=other.b-surf.b-t*slope;
      blocked=max(blocked,other.a*smoothstep(.004,.016+.26*t,gap));
    }
    vec3 segmentation=textureLod(hairTex,src,0.).rgb;
    // Near-field occlusion from the nose ridge and hair crossing the skin.
    if(lampContact>0.){
      float nearBlock=0.;
      float hairHere=segmentation.b;
      for(int j=1;j<=4;j++){
        float t=.008*float(j);
        vec4 nearSurf=faceSurface(tile+dir*t,float(i));
        float protrusion=nearSurf.b-surf.b-t*min(slope,2.);
        float fringe=textureLod(hairTex,src+dir*t*box.zw,0.).b;
        nearBlock+=max(nearSurf.a*smoothstep(.002,.018,protrusion),
          max(0.,fringe-hairHere)*.85)*(.35-.04*float(j));
      }
      contact=nearBlock*smoothstep(.05,.32,length(delta))*smoothstep(.15,.9,surf.a);
    }
    float shadow=lampShadow*.01;
    float softness=lampSize*.01;
    float diffuse=smoothstep(-.25-.45*softness,1.,facing);
    blocked*=1.-.62*softness;
    faceLevel=faceLevels[i/4][i%4];
    skinConfidence=segmentation.g;
    if(fillPower>0.){
      vec2 f=(depthUV*vec3(fillX,fillY,1.)).xy-src;
      vec3 fl=normalize(vec3(f/box.zw,1.35));
      supplemental+=fillPower*.01*(.18+.72*max(0.,dot(normal,fl)))/(1.+dot(f,f));
    }
    if(rimPower>0.){
      vec2 r=((depthUV*vec3(rimX,rimY,1.)).xy-src)/box.zw;
      float side=max(0.,dot(normal.xy,r/max(.001,length(r))));
      supplemental+=rimPower*.018*side*pow(1.-normal.z,1.25);
    }
    float visibility=1.-blocked*shadow;
    float spec=pow(max(0.,dot(normal,normalize(L+vec3(0.,0.,1.)))),20.);
    float key=mix(.64,diffuse,.48+.52*shadow);
    vec4 field=ambientField[i];
    float existing=dot(field.xy,normal.xy)-field.w;
    // Invert only broad lighting, preserving the source texture and hue.
    float removal=0.;
    vec2 atlasSize=vec2(textureSize(faceAtlas,0));
    if(lampNeutralize>0. && atlasSize.y>faceCount*atlasSize.x){
      vec2 origin=vec2(float(i%6)*32.,faceCount*atlasSize.x+float(i/6)*32.);
      vec2 measured=textureLod(faceAtlas,(origin+clamp(tile*32.,.5,31.5))/atlasSize,0.).rg;
      float old=(measured.r*255.-128.)*(.32/127.);
      float y=dot(color,vec3(.213,.715,.072));
      float protect=smoothstep(.055,.21,y)*(1.-smoothstep(.76,.97,max(color.r,max(color.g,color.b))));
      protect*=1.-smoothstep(.13,.26,color.r-color.g);
      float oppose=dot(field.xy,dir)/max(.04,length(field.xy));
      removal=lampNeutralize*.01*measured.g*protect*segmentation.g*(1.-segmentation.b)
        *(.64-.32*oppose);
      float bias=mix(old,existing,.24);
      correction=clamp(-bias/max(.22,field.z+bias),-.23,.48)*removal;
    }
    float balance=clamp((.55-field.z)*.85-existing*2.1*(1.-removal),-.56,.68);
    float compensation=1.+balance*lampAmbient*.01;
    float added=localFalloff*(.11+visibility*(1.18*key+.13*spec))*compensation;
    if(lampCatch>0.){
      glint=max(eyeGlint(tile,L,4*i),eyeGlint(tile,L,4*i+2))
        *visibility*sqrt(localFalloff)*lampCatch*.01;
    }
    coverage=smoothstep(.04,.99,surf.a);
    if(lampScatter>0. && skinConfidence>0.){
      float skin=skinConfidence;
      float spread=0.;
      for(int j=0;j<4;j++){
        vec2 offset=(j<2?vec2(.023,0.):vec2(0.,.023))*(j%2==0?1.:-1.);
        vec4 adj=faceSurface(tile+offset,float(i));
        vec2 n=adj.rg*2.-1.;
        vec3 normalAt=vec3(n,sqrt(max(0.,1.-dot(n,n))));
        float edge=adj.a*(1.-smoothstep(.015,.055,abs(adj.b-surf.b)));
        spread+=edge*(smoothstep(-.25,1.,dot(normalAt,L))-diffuse);
      }
      scatter=skinDiffusion(color,diffuse,diffuse+spread*.25,skin*lampScatter*.01);
    }
    keyGain=added;
    break;
  }
  vec3 base=clamp(color,0.,1.);
  float gain=mix(.19*falloff,keyGain,coverage);
  vec2 stroke=brushCorrection(lightPaint);
  gain=gain*(1.-stroke.y)+keyGain*stroke.x;
  coverage=coverage*(1.-stroke.y)+stroke.x;
  float occlusion=contact*lampContact*.01*(1.-stroke.y);
  gain*=1.-.55*occlusion;
  float factor=correction*coverage*lampPower*.01*faceLevel;
  float peak=max(base.r,max(base.g,base.b));
  base*=1.+min(factor,(1.-peak)/max(.001,peak));
  base*=1.-.002*lampPower*occlusion*faceLevel;
  float power=mix(1.,faceLevel,coverage);
  vec3 exposureGain=vec3(1.04,1.,.96)*(gain*lampPower*.01+supplemental*coverage)*power;
  exposureGain*=1.+scatter*coverage;
  vec3 lit=base*(1.+exposureGain)/(1.+base*exposureGain);
  lit=finishLight(color,lit,p,skinConfidence*coverage,lampSkin,lampHighlights,lampTexture,lampTemp);
  return mix(lit,vec3(1.,.985,.96),clamp(glint*coverage*lampPower*.016*power,0.,1.));
}
uniform sampler2D focusOrMaterial;
uniform float hasFocusPaint,focusOverlay;
float defocus(vec2 point){
 vec2 z=sceneAt(point);
 float gap=max(lensNear*.01-z.r,z.r-lensFar*.01);
 float amount=smoothstep(0.,.24,gap);
 if(lensManual<.5)amount*=1.-smoothstep(.14,.84,z.g);
 if(hasFocusPaint>.5){
   // Premultiplied white forces focus, black restores the full blur radius.
   vec2 paint=textureLod(focusOrMaterial,point,0.).ra;
   amount=amount*(1.-paint.y)+paint.y-paint.x;
 }
 return clamp(amount,0.,1.);
}
vec3 bokeh(vec2 p,vec2 dims,vec3 sharpColor){
 float radius=defocus(p)*blur*.00032*min(dims.x,dims.y);
 if(radius<.45)return sharpColor;
 float lod=max(0.,log2(radius*.26));
 vec3 sum=vec3(0.);float mass=0.;
 for(int i=0;i<36;i++){
   float a=float(i)*2.399963;
   float r=sqrt((float(i)+.5)/36.);
   float weight=1.-.78*smoothstep(.66,1.,r);
   if(lensShape==1.)weight*=1.+1.8*smoothstep(.52,.9,r);
   if(lensShape==2.)r*=.809017/cos(mod(a,1.256637)-.628319);
   if(lensShape==3.)r=sqrt(.32+.68*r*r);
   vec2 d=vec2(cos(a),sin(a))*r;
   if(lensShape==4.)d.x*=.52;
   if(lensShape==5.){
    vec2 axis=normalize(p-.5+vec2(.0001,0.));
    d.x*=1.-.85*length(p-.5);
    d=mat2(axis,vec2(-axis.y,axis.x))*d;
   }
   vec2 q=p+d*radius/dims;
   float amount=defocus(q);
   vec3 color=textureLod(photo,q,lod).rgb;
   weight*=smoothstep(.01,.32,amount)*(1.+3.*smoothstep(.68,1.,lum(color)));
   sum+=color*weight;mass+=weight;
 }
 return mix(sharpColor,sum/max(.0001,mass),smoothstep(.45,2.,radius)*smoothstep(0.,1.,mass));
}
// Film trails keep a sharp exposure under a directional, highlight-weighted streak.
vec3 creativeBlur(vec2 p, vec2 dims, vec3 base){
  float strength=blur*.01;
  float angle=radians(blurAngle);
  vec2 direction=vec2(cos(angle),sin(angle))*min(dims.x,dims.y)/dims;
  vec2 radial=(p-.5)*dims;
  vec3 sum=vec3(0.);
  float total=0.;
  for(int i=0;i<31;i++){
    float t=float(i)/15.-1.;
    vec2 offset;
    float weight=1.-.72*abs(t);
    if(blurFilter<1.5){
      offset=direction*(t+.26)*.042*strength;
    }else if(blurFilter<2.5){
      offset=direction*t*.05*strength;
    }else if(blurFilter<3.5){
      offset=(.5-p)*(t+1.)*.12*strength;
    }else if(blurFilter<4.5){
      float r=t*.23*strength;
      offset=(mat2(cos(r),sin(r),-sin(r),cos(r))*radial-radial)/dims;
    }else{
      float r=float(i)*2.39996;
      offset=vec2(cos(r),sin(r))*sqrt(float(i)/30.)*.032*strength*min(dims.x,dims.y)/dims;
      weight=1.-float(i)/36.;
    }
    vec3 sampleColor=texture(photo,p+offset).rgb;
    if(blurFilter<1.5 || blurFilter>4.5)weight*=1.+2.*smoothstep(.52,1.,lum(sampleColor));
    sum+=sampleColor*weight;
    total+=weight;
  }
  vec3 trail=sum/total;
  float mixAmount=blurFilter<1.5?.76:blurFilter>4.5?.68:1.;
  return clamp(base+(trail-texture(photo,p).rgb)*mixAmount*smoothstep(0.,.45,strength),0.,1.);
}
uniform float bakeSize;
uniform sampler2D flashSkin;
uniform float flashSpec, flashFalloff, flashBloom, useMaterial;
float brightSpot(vec2 coord){
  float level=lum(texture(photo,coord).rgb);
  vec2 source=(depthUV*vec3(coord,1.)).xy;
  float accent=texture(flashSkin,source).b;
  return smoothstep(.72,.99,level)+accent*.6*smoothstep(.16,.52,level);
}
float flashHalo(vec2 p,vec2 dims){
  float sum=0.;
  for(int j=0;j<12;j++){
    float t=float(j)+.5;
    vec2 d=vec2(cos(t*2.4),sin(t*2.4))*min(dims.x,dims.y)/dims;
    sum+=brightSpot(p+d*(.001+.024*t*t/144.));
  }
  return sum/12.;
}
uniform float flashShadow,flashSurface,hasCloth;
// Trace toward an on-camera flash slightly above and left of the lens.
// Only a nearer subject can occlude a background receiver. Spread increases
// with separation, while distant scenery receives little direct flash.
float flashOcclusion(vec2 uv0,vec2 unit,float receiver,float subject){
  if(hasDepth<.5 || flashShadow<=0. || subject>.98)return 0.;
  float sum=0.;
  for(int j=1;j<=8;j++){
    float t=float(j)/8.;
    vec2 q=uv0-vec2(.036-flashOffset*.00085,.052)*unit*t;
    if(any(lessThan(q,vec2(0.))))break;
    float gap=receiver-sceneAt(q).r;
    float reach=smoothstep(t*.38,t*.82+.035,gap);
    if(reach<=0.)continue;
    vec2 spread=vec2(.012,-.008)*unit*t*(1.+flashSize*.025);
    float edge=.5*textureLod(mask,q,0.).a+
      .25*(textureLod(mask,q+spread,0.).a+textureLod(mask,q-spread,0.).a);
    sum+=reach*smoothstep(.4,.92,mix(edge,1.-edge,invert))*(1.2-.6*t);
    if(sum>=3.5)break;
  }
  return (1.-subject)*smoothstep(0.,3.5,sum)*(1.-.7*smoothstep(.65,1.,receiver));
}
uniform float flashPortrait, flashPower, flashFace, flashAmbient, flashMeter, flashCast;
uniform float warpCount;
vec3 colorAdjust(vec3 c,out float coverage){
float mx=max(max(c.r,c.g),c.b),mn=min(min(c.r,c.g),c.b),d=mx-mn;
coverage=0.;
if(gradeFlags.x>.5 && d>.0001){
float h=(mx==c.r?(c.g-c.b)/d:mx==c.g?2.+(c.b-c.r)/d:4.+(c.r-c.g)/d)*60.;
float centers[8]=float[8](0.,30.,60.,120.,180.,235.,275.,315.);
vec3 v=vec3(0.);float sum=0.;
for(int i=0;i<8;i++){
float w=1.-smoothstep(0.,i<2?32.:60.,abs(mod(h-centers[i]+180.,360.)-180.));
if(float(i)==mixPreview)coverage=w;
v+=mixer[i]*w;sum+=w;
}
coverage=coverage/max(.01,sum)*smoothstep(.005,.09,d);
v/=max(.01,sum);
c=mn+d*hue((h+v.x*.45)/360.);
c=mix(vec3(lum(c)),c,1.+v.y*.01)+v.z*.006*d;
}
c=mix(vec3(lum(c)),c,(1.-mono)*max(0.,1.+sat*.01+vib*.01*(1.-d)));
float l=clamp(lum(c)-balance*.003,0.,1.);
float r=.22+blend*.004;
for(int i=0;i<4;i++){
float w=i==3?1.:1.-smoothstep(0.,r,abs(l-float(i)*.5));
if(grade[i].y==0. && grade[i].z==0.)continue;
vec3 g=grade[i],t=hue(g.x/360.);
c+=w*((t-lum(t))*g.y*.005+g.z*.003);
}
return c;
}
void main(){
if(warpCount>0.){
  vec2 dims=vec2(textureSize(photo,0));
  vec2 pos=uv;
  for(int i=int(warpCount)-1;i>=0;i--){
    vec4 dab=warpDabs[2*i];
    vec2 delta=pos-dab.xy;
    float r=length(delta*dims)/(dab.z*min(dims.x,dims.y));
    float weight=1.-smoothstep(.0,1.,r);
    pos+=(delta*dab.w-warpDabs[2*i+1].xy)*weight;
  }
  result=texture(photo,clamp(pos,vec2(0.),vec2(1.)));
  return;
}
if(localPass < -2.5){
  // Scale with the short edge so preview and export have the same softness.
  vec2 dims=vec2(textureSize(photo,0));
  float radius=min(dims.x,dims.y)*.035*pow(blur*.01,1.5);
  float lod=log2(max(1.,radius));
  vec2 delta=radius/dims;
  vec4 sum=vec4(0.);
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    float weight=float((2-abs(x))*(2-abs(y)));
    sum+=weight*textureLod(photo,uv+vec2(x,y)*delta,lod);
  }
  result=sum/16.;
  return;
}
if(localPass < -1.5){
  vec4 source=texture(photo,uv);
  result=vec4(creativeBlur(uv,vec2(textureSize(photo,0)),source.rgb),source.a);
  return;
}
vec2 q=uv-.5;
vec2 p=uv;
if(localPass<.5){
  vec2 d=q-vec2(shiftX,shiftY)*.004;
  vec2 tilt=vec2(tiltH,tiltV)*.0035;
  float fit=1.-dot(abs(tilt),vec2(.5));
  d*=fit/(1.+dot(tilt,d));
  d*=exp2(vec2(-stretch,stretch)*.005)/(1.+scaleDelta*.01);
  d*=1.+projection*.006*dot(d,d);
  p=.5+d;
}
p+=q*dot(q,q)*distortion*.004;
vec2 dims=vec2(textureSize(photo,0));
if(localPass<.5)p=sculpt(p,dims);
vec4 original=texture(photo,p);
vec3 c=original.rgb;
if(localPass>.5){
float a=texture(mask,uv).a;
a=mix(a,1.-a,invert)*opacity*.01;
float level=lum(c);
c+=.003*(high*smoothstep(.35,1.,level)+shadow*(1.-smoothstep(.0,.68,level))+white*level*level*level+black*pow(max(0.,1.-level),3.));
if(textureAmt!=0.||sharp!=0.||noise!=0.)c+=(c-sampleBlur(p,2.5))*textureAmt*.01+(c-sampleBlur(p,1.))*(sharp*.018-noise*.009);
c+=(c-.55)*haze*.006;
if(clarity!=0.)c+=clarity*.014*(c-sampleBlur(p,5.));
c*=exp2(exposure*.55);
c+=.009*softLight*max(vec3(0.),c*(1.-c));
c=(c-.45)*(1.+contrast*.009)+.45;
c+=vec3(temp,-tint,-temp)*.002;
float coverage;
c=colorAdjust(c,coverage);
if(mixPreview>=0.) c=mix(vec3(lum(c)*.23),mix(c*1.15+.12,vec3(.35,.96,1.),.42),sqrt(coverage));
original=texture(photo,uv); c=mix(original.rgb,c,a);
if(flashPower>0.){
  float strength=flashPower*.01;
  vec2 src=(depthUV*vec3(uv,1.)).xy;
  float subject=mix(texture(mask,uv).a,1.-texture(mask,uv).a,invert);
  float z=hasDepth>.5 ? sceneAt(p).r : .38;
  vec2 unit=min(dims.x,dims.y)/dims;
  vec2 dx=vec2(unit.x,0.), dy=vec2(0.,unit.y);
  float portrait=flashPortrait*.01;
  // Separate background exposure from subject metering, preserving deep blacks.
  // Expose ambient light in stops. Let bright sources and saturated lights survive.
  float peak=max(c.r,max(c.g,c.b));
  float ambientGain=(1.+portrait*2.05)*smoothstep(.015,.24,lum(c))
    *(1.-.85*smoothstep(.76,1.,peak));
  float stops=flashAmbient*.01*ambientGain*mix(1.,.72+.57*z,hasDepth*flashFalloff*.01);
  vec3 ambient=c*exp2(-strength*stops*vec3(.97,1.,1.03));
  ambient*=1.-strength*.0045*flashShadow*flashOcclusion(uv,unit,z,subject);
  // Background still receives ambient dimming and projected shadows.
  // Skin, material, diffusion and bloom contributions are all zero here.
  if(subject<=0.){
    result=vec4(mix(c,ambient,opacity*.01),original.a);
    return;
  }
  vec4 classes=texture(flashSkin,src);
  vec3 guide=classes.rgb;
  float face=smoothstep(.12,.88,guide.r)*flashFace*.01;
  float hair=smoothstep(.18,.9,guide.g);
  float y=lum(c);
  // Estimate broad shading separately from fine features. Protect lashes and lip pigment.
  vec3 base=sampleBlur(p,clamp(min(dims.x,dims.y)*.006,2.,18.));
  float shade=lum(base);
  float pigment=smoothstep(.09,.25,c.r-c.g)*smoothstep(.015,.12,c.b-c.g+.04);
  face*=1.-.72*pigment;
  float bias=1.-smoothstep(.26,.76,flashMeter);
  float shadow=1.-smoothstep(.12,.72,shade);
  float fill=smoothstep(.035,.2,y)*(.36+.38*shadow+face*(.47+1.15*bias+.64*shadow));
  float distanceGain=1./pow(.79+.84*z,2.);
  float falloff=mix(1.,distanceGain,flashFalloff*.01*hasDepth);
  vec2 slope=vec2(0.);
  if(hasDepth>.5){
    slope=vec2(heightAt(p-.012*dx)-heightAt(p+.012*dx),
               heightAt(p-.012*dy)-heightAt(p+.012*dy))/.032;
  }
  float front=inversesqrt(1.+dot(slope,slope));
  fill*=clamp(1.+flashOffset*.006*(uv.x-.5),.7,1.3);
  float contrastSpot=smoothstep(.02,.18,y-shade);
  float reflectivity=smoothstep(.52,.98,y)*(.25+.75*contrastSpot);
  float roughness=.78-.58*reflectivity;
  float metal=contrastSpot*smoothstep(.32,.92,y);
  if(useMaterial>.5){
    vec4 map=texture(focusOrMaterial,src);
    vec2 n=map.xy*2.-1.;
    front=sqrt(max(0.,1.-dot(n,n)));
    roughness=map.z;
    metal=map.w;
  }
  fill*=falloff*mix(1.,.68+.4*front,min(1.,flashSpec*.03));
  float materialMix=flashSurface*.01;
  float skin=smoothstep(.1,.85,guide.r);
  float fabric=hasCloth*classes.a*(1.-skin)*(1.-hair);
  float hard=(1.-max(skin,hair))*(1.-fabric*.84);
  float metallic=hard*metal;
  float glass=hard*(1.-metal)*smoothstep(.38,.92,1.-roughness)
    *smoothstep(.08,.6,reflectivity+contrastSpot);
  fill*=mix(1.,1.+.09*fabric-.36*metallic-.24*glass,materialMix);
  vec3 detail=c-base;
  vec3 smoothSkin=c-detail*.26*face*(1.-smoothstep(.015,.09,length(detail)));
  vec3 diffuseFill=vec3(fill);
  if(flashScatter>0. && skin>.02){
    float spread=0.;
    for(int j=0;j<4;j++){
      vec2 stepUV=(j<2?dx:dy)*.009*(j%2==0?1.:-1.);
      vec2 neighbor=uv+stepUV;
      float adjacent=lum(textureLod(photo,neighbor,0.).rgb);
      float edge=textureLod(flashSkin,(depthUV*vec3(neighbor,1.)).xy,0.).r
        *(1.-smoothstep(.12,.32,abs(adjacent-y)));
      spread+=edge*(adjacent-y);
    }
    diffuseFill*=1.+skinDiffusion(c,y,y+spread*.25,skin*flashScatter*.01);
  }
  vec3 lit=smoothSkin*(1.+diffuseFill)/(1.+diffuseFill*smoothSkin);
  float warmth=clamp(c.r-c.b,0.,.44)*(.5+.8*smoothstep(.09,.37,flashCast));
  lit+=face*warmth*vec3(.014,.036,.29)*(1.-smoothstep(.72,1.,y));
  float sheen=smoothstep(.34,.78,y)*(1.-smoothstep(.76,.98,y));
  lit+=face*sheen*(.023+.064*smoothstep(.01,.13,y-shade));
  // Hair streaks follow local strand contrast, with a broader response along the tangent.
  float streak=0.;
  if(hair>.02){
    vec2 grad=vec2(lum(texture(photo,p+.002*dx).rgb)-lum(texture(photo,p-.002*dx).rgb),
                   lum(texture(photo,p+.002*dy).rgb)-lum(texture(photo,p-.002*dy).rgb));
    vec2 tangent=vec2(-grad.y,grad.x)/max(.001,length(grad));
    vec2 along=tangent*.006*unit;
    float strand=.5*(lum(texture(photo,p+along).rgb)+lum(texture(photo,p-along).rgb));
    streak=hair*smoothstep(.01,.13,.6*y+.4*strand-shade+.025)*(.35+.65*front);
  }
  float lobe=pow(front,mix(85.,6.,roughness)/(1.+flashSize*.025));
  float gloss=(1.-roughness)*(1.-roughness);
  float glint=(.48*metal+.36*gloss)*(.3+.7*lobe)+.24*reflectivity;
  float skinGlint=face*guide.b*(.09+.19*front)*smoothstep(.12,.56,shade);
  vec3 spec=vec3(1.,.98,.96)*(skinGlint+.22*streak)
    +mix(vec3(1.),c,metal*.58)*glint*(1.-face*.7);
  // Broad skin sheen, matte textile, tinted metal and neutral glass glints.
  vec3 response=spec*(1.-.8*fabric);
  response+=vec3(1.,.95,.9)*skin*.055*sheen*front;
  response+=mix(vec3(1.),c,.65)*metallic*(.12+.52*lobe);
  response+=vec3(.92,.97,1.)*glass*(.12+.55*pow(front,96.));
  spec=mix(spec,response,materialMix);
  vec3 bloom=vec3(0.);
  if(flashBloom>0.)bloom=vec3(1.,.955,.91)*flashHalo(p,dims)*flashBloom*.0036;
  vec3 reflected=(spec*flashSpec*.01+bloom)*falloff;
  lit=finishLight(c,lit,p,skin,flashSkinTone,flashHighlights,flashTexture,flashTemp);
  reflected*=lightTint(flashTemp)*(1.-.82*flashHighlights*.01*smoothstep(.54,.97,y));
  // Meter the combined light once, including bloom and landmark highlights.
  // Use the local base for exposure so fine contrast survives the lift.
  float ink=smoothstep(.045,.19,shade-y);
  float lipstick=smoothstep(.075,.22,c.r-c.g)*(1.-smoothstep(.01,.115,c.g-c.b));
  float makeup=max(ink,lipstick);
  float plane=mix(.63,1.,front)*(.82+.18*smoothstep(.18,.64,shade));
  float skinWeight=portrait*face*(1.-makeup)*smoothstep(.08,.3,y);
  float yellow=clamp(min(c.r-c.b,c.g-c.b)*1.6,0.,.26);
  lit+=skinWeight*yellow*vec3(.01,.035,.32)*(1.-smoothstep(.6,.92,y));
  float highlight=guide.b*plane*smoothstep(.15,.55,shade);
  reflected+=skinWeight*highlight*flashSpec*.007*falloff*lightTint(flashTemp);
  vec3 diffuse=lit-c;
  float headroom=1.-smoothstep(.38,.91,shade);
  float gain=mix(.38,.88,headroom)*plane;
  // Preserve the source chroma in eyeliner, blush and lip colour.
  diffuse=mix(diffuse,mix(diffuse,vec3(lum(diffuse)),.42+.4*makeup)
    *gain*(1.-.76*makeup),skin);
  lit=c+diffuse;
  reflected*=1.-skin*.82*makeup;
  reflected*=1.-.8*smoothstep(.58,.95,y);
  // Soft knee on total added luminance, keeping the hue of the light.
  vec3 added=lit-c+(1.-lit)*reflected;
  float budget=max(.018,(1.-y)*(.38+.16*bias+.15*highlight));
  float ratio=max(0.,lum(added))/budget;
  lit=c+added*inversesqrt(1.+ratio*ratio);
  // Frontal bounce opens broad skin shadows without lifting black lashes or clipping highlights.
  float bounce=skin*flashFace*.01*smoothstep(.045,.28,y)
    *(1.-smoothstep(.48,.9,shade))*(1.-.52*makeup);
  vec3 direct=(lit-c)*(1.-portrait*(.94*fabric+.92*hair));
  direct+=bounce*(.126+.052*bias)*vec3(1.,.91,.86)*lightTint(flashTemp)
    *(1.-.62*smoothstep(.65,1.,c));
  // Retain the darker base of hair and clothing under a short flash.
  float absorption=portrait*flashAmbient*.01*(.09*fabric+.83*hair);
  vec3 subjectLight=c*exp2(-strength*absorption)+strength*direct;
  vec3 toned=mix(ambient,min(subjectLight,vec3(1.)),subject);
  c=mix(c,toned,opacity*.01);
}
result=vec4(mix(c,vec3(1.,.04,.32),overlay*a*.54),original.a);return;
}
float fw=length((features[4]-features[5])*dims);
float highlighted=0.;
if(hairAmount>0.||skinOverlay==3.){
 float hair=texture(hairTex,(depthUV*vec3(p,1.)).xy).r;
 vec3 dye=hairTint*(.28+.82*lum(c))+vec3(.34*lum(c));
 hair=correctedArea(hairPaint,smoothstep(.12,.93,hair));
 if(skinOverlay==3.)highlighted=hair;
 c=mix(c,dye,hairAmount*.01*hair);
}
float area=0.;
if(fw>1.){
vec2 center=(features[0]+features[6])*.5;
vec2 axis=normalize((features[0]-features[6])*dims);
vec2 d=(p-center)*dims;
area=hasSkinOutline>.5?texture(skinBase,p).a:1.-smoothstep(.77,1.,length(vec2(dot(d,vec2(axis.y,-axis.x))/(fw*.5),dot(d,axis)/(length((features[0]-features[6])*dims)*.52))));
// Extend only the selected forehead towards the hairline, not neighbouring faces.
vec2 brow=(p-features[6])*dims/fw;
float forehead=fall(vec2(dot(brow,vec2(axis.y,-axis.x)),dot(brow,axis)*1.55),.55);
if(hasSkinOutline<1.5 && forehead>0.){
 float confidence=texture(hairTex,(depthUV*vec3(p,1.)).xy).g;
 area=max(area,smoothstep(.26,.78,confidence)*smoothstep(.01,.35,forehead));
}
for(int i=1;i<=3;i++)area*=1.-fall((p-features[i])*dims,fw*(i==3?.23:.145));
if(hasSkinOutline<1.5)area*=smoothstep(.015,.16,lum(c));
area=correctedArea(skinPaint,area);
if(skinOverlay==1.)highlighted=area;
if(area>0. && (smoothSkin>0. || poreSmooth>0. || shineCut>0. || evenSkin>0.)){
 vec3 b=(sampleBlur(p,fw*.006)+sampleBlur(p,fw*.012))*.5;
 if(poreSmooth>0. || evenSkin>0. || shineCut>0.){
   // Keep fine detail separate from uneven local shading and chroma.
   vec3 fine=sampleBlur(p,max(.65,fw*.0026));
   vec3 broad=(b+sampleBlur(p,fw*.024)+sampleBlur(p,fw*.038))/3.;
   float y=lum(c),baseY=lum(broad);
   float gate=area*(1.-smoothstep(.065,.21,length(fine-broad)));
   c+=(b-fine)*gate*poreSmooth*.0075;
   c+=((broad-baseY)-(fine-lum(fine)))*gate*evenSkin*.008;
   float hot=smoothstep(.52,.94,y)*smoothstep(.01,.14,y-baseY);
   c+=(broad-c)*hot*area*shineCut*.007;
 }
c=mix(c,b,area*smoothSkin*.009*(1.-smoothstep(.05,.24,length(c-b))));
}
if(area>0. && (faceFill!=0. || faceSide!=0. || faceUp!=0.)){
 vec2 xy=vec2(dot(d,vec2(axis.y,-axis.x)),dot(d,axis))/fw;
 float light=faceFill*.006+dot(xy,vec2(faceSide,faceUp))*.014;
 float y=lum(c);
 c*=exp2(light*area*smoothstep(.015,.14,y)*(1.-smoothstep(.62,.98,y)));
}
c+=area*(skin*.0016+vec3(.001,.0001,-.001)*warmth);
if(toneAmount>0.)c=mix(c,toneTint+vec3((lum(c)-.62)*.85),area*toneAmount*.007);
for(int i=0;i<2;i++){
 vec2 delta=(p-features[i+1])*dims;
 if(length(delta)>fw*.16)continue;
 vec2 eye=vec2(dot(delta,vec2(axis.y,-axis.x)),dot(delta,axis));
 if(underEye>0.){
   vec2 zone=eye/fw-vec2(0.,.089);
   float strength=fall(zone*vec2(1.,2.1),.116)*underEye*.01;
   vec3 cheek=texture(photo,p+axis*fw*.067/dims).rgb;
   float y=lum(c);
   float lift=clamp(lum(cheek)-y,0.,.17)*smoothstep(.035,.18,y);
   c+=strength*(vec3(lift*.76)+.22*((cheek-lum(cheek))-(c-y)));
 }
 if(eyeDetail>0. || eyeClarity>0.){
   float eyeMask=fall(eye*vec2(1.,1.8),fw*.15);
   c+=(c-sampleBlur(p,1.4))*eyeDetail*.021*eyeMask;
   float y=lum(c);
   c+=eyeMask*eyeClarity*.01*(.38*(c-sampleBlur(p,max(.9,fw*.007)))+.26*y*(1.-y));
 }
 if(irisAmount>0.){
  int j=i*4;
  float radius=length((irises[j+1]-irises[j])*dims);
  vec2 lids=(irises[j+3]-irises[j+2])*dims;
  if(radius<.1 || length(lids)<.2)continue;
  float r=length((p-irises[j])*dims)/radius;
  float aperture=length(vec2(eye.x/(fw*.10),dot((p-(irises[j+2]+irises[j+3])*.5)*dims,axis)/(.52*length(lids))));
  float alpha=smoothstep(.28,.49,r)*(1.-smoothstep(.83,1.,r))*(1.-smoothstep(.74,1.,aperture))*(1.-smoothstep(.55,.9,lum(c)));
  c=mix(c,irisTint*(.41+1.1*lum(c)),alpha*irisAmount*.01);
 }
}
if(noseLift!=0.){
  vec2 n=(p-features[7])*dims/fw;
  float u=dot(n,vec2(axis.y,-axis.x)),v=dot(n,axis);
  float ridge=exp(-900.*u*u)-.5*exp(-400.*(abs(u)-.067)*(abs(u)-.067));
  c+=noseLift*.00095*ridge*smoothstep(-.29,-.14,v)*(1.-smoothstep(.0,.075,v));
}
if(teeth>0.||lipAmount>0.||skinOverlay==2.){
  vec2 coverage=vec2(0.);
  if(length((p-features[3])*dims)<fw*.38)coverage=mouthCoverage(p,dims,fw);
  coverage.x=correctedArea(lipPaint,coverage.x);
  if(skinOverlay==2.)highlighted=coverage.x;
  float enamel=coverage.y*smoothstep(.29,.64,lum(c))*(1.-smoothstep(.06,.23,c.r-c.g));
  c=mix(c,vec3(lum(c)+(1.-lum(c))*.46),enamel*teeth*.009);
  float amount=coverage.x*lipAmount*.01;
  vec3 tint=lipTint*(.42+.58*lum(c)/max(.1,lum(lipTint)));
  c=mix(c,tint,amount*.91);
}
}
if(localPass<-.5){result=vec4(c,original.a);return;}
// Generate the exact RGB lattice on the GPU (red fastest, blue slowest).
if(bakeSize>1.){
  vec2 cell=floor(gl_FragCoord.xy);
  c=vec3(mod(cell.x,bakeSize),floor(cell.x/bakeSize),cell.y)/(bakeSize-1.);
}
if(sharp!=0.||noise!=0.||textureAmt!=0.){
  vec3 fine=sampleBlur(p,1.);
  c+=(c-fine)*(sharp*.018-noise*.009)+(c-sampleBlur(p,2.5))*textureAmt*.01;
}
if(clarity!=0.)c+=(c-sampleBlur(p,8.))*clarity*.012;
bool lens=blurFilter<.5 && blur>0.;
if(blurFilter>.5 && blur>0.)c=creativeBlur(p,dims,c);
if(lens&&hasDepth>.5)c=bokeh(p,dims,c);
if((lens&&hasDepth<.5)||glow>0.){
 vec3 b=vec3(0.),halo=vec3(0.);
 float low=.8-.008*glowRange;
 for(int i=1;i<=20;i++){
  float t=float(i)*2.4;
  vec2 d=vec2(cos(t),sin(t))*sqrt(float(i));
  if(lens) b+=texture(photo,p+d*blur*.00004).rgb*.05;
  if(glow>0.){
   vec3 light=texture(photo,p+d*(.00025+spread*.000055)*min(dims.x,dims.y)/dims).rgb;
   halo+=light*smoothstep(low,low+.25,lum(light))*.05;
  }
 }
 if(lens&&hasDepth<.5)c=mix(c,b,blur*.01);
 if(glowStyle>1.5)halo*=vec3(1.22,.83,.56);
 if(glowStyle>.5&&glowStyle<1.5)c=mix(c,halo,glow*.002);
 c+=halo*glow*.006*(1.-clamp(c,0.,1.)*.7);
}
if(lampPower>0.||fillPower>0.||rimPower>0.||lightOverlay>.5){
  float litMask;
  c=portraitLight(p,c,litMask);
  if(lightOverlay>.5)highlighted=litMask;
}
if(proTransform.x>0.)c=inputTransform(c);
if(wheelLX!=0.||wheelLY!=0.||wheelLV!=0.||wheelMX!=0.||wheelMY!=0.||wheelMV!=0.||
   wheelGX!=0.||wheelGY!=0.||wheelGV!=0.||wheelOX!=0.||wheelOY!=0.||wheelOV!=0.){
  c+=wheelColor(wheelOX,wheelOY,wheelOV)*.25;
  c+=wheelColor(wheelLX,wheelLY,wheelLV)*.25*(1.-c);
  c=pow(max(c,vec3(0.)),exp2(-wheelColor(wheelMX,wheelMY,wheelMV)));
  c*=exp2(wheelColor(wheelGX,wheelGY,wheelGV));
}
if(preExposure!=0.)c=round(clamp(c*exp2(preExposure*.55),0.,1.)*255.)/255.;
if(preLift!=0.||preSkin>0.)c=baseGrade(clamp(c,0.,1.),preLift,preSkin);
c*=exp2(exposure*.55);
c+=.009*softLight*max(vec3(0.),c*(1.-c));
float l=clamp(lum(c),0.,1.);
c+=.003*(high*smoothstep(.35,1.,l)+shadow*(1.-smoothstep(.0,.68,l))+white*l*l*l+black*pow(1.-l,3.));
c=(c-.45)*(1.+contrast*.009+haze*.006)+.45-haze*.001;
c+=vec3(temp+.4*tint,-tint,-temp+.4*tint)*.002;
if(recoverLights>0.){
 float peak=max(c.r,max(c.g,c.b));
 float excess=max(0.,peak-.6);
 c*=1.-recoverLights*.01*excess*excess/((.4+excess)*max(.001,peak));
}
// Compress before clipping, scaling channels together to retain highlight hue.
if(filmControls.y>0.){
 float peak=max(c.r,max(c.g,c.b)), knee=rollStart*.01;
 float excess=max(0.,peak-knee);
 c*=1.-filmControls.y*excess*excess/((1.-knee+excess)*max(.001,peak));
}
c=clamp(c,0.,1.);
float coverage;
c=colorAdjust(c,coverage);
c=clamp(c,0.,1.);
if(gradeFlags.y>.5){
vec3 u=(c*255.+.5)/256.;
c=vec3(texture(curves,vec2(u.r,.5)).r,texture(curves,vec2(u.g,.5)).g,texture(curves,vec2(u.b,.5)).b);
}
if(size>1.) c=mix(c,texture(cube,(clamp((c-lutLow)/(lutHigh-lutLow),0.,1.)*(size-1.)+.5)/size).rgb,intensity*.01);
if(cineLift!=0.||cineSkin>0.||cineAmber>0.||cineOlive>0.)c=filmGrade(clamp(c,0.,1.));
c+=vignette*.006*smoothstep(midpoint*.005,midpoint*.005+.03+feather*.006,length(q));
if(matchAnchors.w>0.){
 float y=lum(c);
 vec3 delta;
 if(matchAnchors.x<0.){
   float edge=-matchAnchors.x;
   delta=texture(cube,(clamp(c,0.,1.)*(edge-1.)+.5)/edge).rgb-c;
 }else{
 float t=clamp((y-matchAnchors.x)/max(.06,matchAnchors.y-matchAnchors.x),0.,1.);
 float u=clamp((y-matchAnchors.y)/max(.06,matchAnchors.z-matchAnchors.y),0.,1.);
 vec4 z=mix(mix(matchZone[0],matchZone[1],t),matchZone[2],u);
 vec2 d=z.yz;
 vec3 matchBias=vec3(d.x,-dot(d,vec2(.2126,.0722))/.7152,d.y);
   delta=vec3(z.x)+matchBias+(c-y)*z.w;
 }
 int mode=int(cm105+.5);
 // Isolate the exposure shift at middle gray from the tone curve.
 float dl=lum(delta);
 float change=dl;
 if(matchMix.x<1. && mode!=4){
   float pivot=matchAnchors.x<0. ? lum(texture(cube,vec3(.5)).rgb)-.5 : matchZone[1].x;
   change=mix(pivot,dl,matchMix.x);
 }
 float shadows=1.-smoothstep(.08,.5,y);
 float lights=smoothstep(.5,.92,y);
 float zone=dot(matchLevels,vec3(shadows,1.-shadows-lights,lights));
 float d=mode==4?0.:change*zone*matchLight*.01;
 vec3 tint=delta-dl;
 if(mode!=5 && (matchMix.y<1. || matchMix.z<1.)){
   // The LUT neutral axis captures the reference cast at this luminance.
   float edge=-matchAnchors.x;
   vec3 gray=edge>0. ? texture(cube,vec3((clamp(y,0.,1.)*(edge-1.)+.5)/edge)).rgb : vec3(0.);
   vec3 whiteBias=gray-lum(gray);
   vec3 chroma0=c-y;
   if(edge<=0.){
     float lo=clamp((y-matchAnchors.x)/max(.06,matchAnchors.y-matchAnchors.x),0.,1.);
     float hi=clamp((y-matchAnchors.y)/max(.06,matchAnchors.z-matchAnchors.y),0.,1.);
     whiteBias=tint-chroma0*mix(mix(matchZone[0].w,matchZone[1].w,lo),matchZone[2].w,hi);
   }
   vec3 chroma1=chroma0+tint-whiteBias;
   float amount=length(chroma1);
   vec3 direction=amount>.00001?chroma1/amount:chroma0/max(.00001,length(chroma0));
   tint=whiteBias*matchMix.z+direction*mix(length(chroma0),amount,matchMix.y)-chroma0;
 }
 tint*=mode==5?0.:matchColor*.01;
 if((matchAnchors.x<0. && matchGuard.x>=0.) || mode!=0){
   vec4 guard=matchAnchors.x<0. && matchGuard.x>=0. ? matchGuard:vec4(0.);
   float spread=max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));
   float neutral=1.-smoothstep(.015,.105,spread);
   float skin=smoothstep(.015,.09,c.r-c.b)*smoothstep(-.01,.045,c.r-c.g)
      *smoothstep(-.055,.015,c.g-c.b)*(1.-smoothstep(.42,.7,spread));
   if(mode==1){
     // Emphasize the reference colour in shadows and soften bright tones.
     tint*=mix(1.24,1.04,smoothstep(.05,.68,y));
     d*=1.08-.38*smoothstep(.65,1.,y);
     guard.z=1.-(1.-guard.z)*(1.-guard.z);
   }else if(mode==2){
     guard=vec4(0.);
   }else if(mode==3){
     tint*=mix(.57,1.,skin);
     d*=mix(.72,.94,skin);
     guard.x=1.-(1.-guard.x)*(1.-guard.x);
     guard.z=1.-(1.-guard.z)*(1.-guard.z);
   }
   d*=matchAnchors.w;
   tint*=matchAnchors.w*(1.-neutral*guard.y);
   // Allow small corrections while resisting strong casts in warm skin colours.
   float deviation=length(tint);
   tint*=1.-skin*guard.x*smoothstep(.025,.14,deviation);
   float high=smoothstep(.55-.22*skin,.98,max(y,y+d));
   float low=1.-smoothstep(.01,.28,min(y,y+d));
   d*=1.-(d>0.?high*guard.z:low*guard.w);
   float level=clamp(y+d,0.,1.);
   vec3 chroma=c-y+tint;
   float peak=max(chroma.r,max(chroma.g,chroma.b));
   float trough=min(chroma.r,min(chroma.g,chroma.b));
   c=level+chroma*min(1.,min((1.-level)/max(peak,.00001),level/max(-trough,.00001)));
 }else c+=matchAnchors.w*(d+tint);
}
if(proAdjust.w>0.||proSelection.w>0.)c=secondaryGrade(clamp(c,0.,1.));
if(filmControls.x>0.){
 float radius=min(dims.x,dims.y)*(.001+.00008*haloRadius);
 vec3 halo=vec3(0.);
 for(int i=0;i<12;i++){
   float a=float(i)*2.4;
   vec3 tap=texture(photo,p+vec2(cos(a),sin(a))*radius*sqrt(float(i)+1.)/dims).rgb;
   halo+=smoothstep(haloThreshold*.01,1.,lum(tap))*tap;
 }
 c+=vec3(1.,.21,.06)*halo*(filmControls.x/12.)*(1.-smoothstep(.45,.96,lum(original.rgb)));
}
if(filmControls.z>0.){
 vec3 rgb=original.rgb;
 float y=lum(rgb);
 vec2 chroma=rgb.rb-y;
 float rangeScale=.5+skinRange*.01;
 float skin=(1.-smoothstep(.04*rangeScale,.145*rangeScale,length(chroma-vec2(.117,-.112))))*
   smoothstep(.025,.085,rgb.r-rgb.b)*smoothstep(.035,.2,y)*(1.-smoothstep(.82,.99,y));
 c=mix(c,vec3(lum(c))+rgb-y,filmControls.z*skin);
}
if(grain>0.){
 vec2 cell=gl_FragCoord.xy/(1.+grainSize*.032);
 float n=speck(floor(cell)),fineNoise=speck(floor(cell*2.7));
 float noiseValue=mix(n,fineNoise,roughness*.007);
 if(grainMotion>0.){
   vec2 offset=floor(1024.*fract(grainFrame*vec2(.618034,.414214)));
   float moving=mix(speck(floor(cell)+offset),speck(floor(cell*2.7)+offset),roughness*.007);
   noiseValue=mix(noiseValue,moving,grainMotion*.01);
 }
 c+=grain*.0019*noiseValue;
}
if(useSurface>0.){
 vec2 aspect=vec2(surfaceAspect,1.);
 float cs=cos(surfaceRotation),sn=sin(surfaceRotation);
 vec2 localUV=mat2(cs,-sn,sn,cs)*((uv-.5-vec2(surfaceX,surfaceY)*.01)*aspect)/aspect;
 vec2 sampleUV=localUV*(1.-2.*vec2(surfaceFlipX,surfaceFlipY))/(max(.25,surfaceScale*.01)*useSurface)+.5;
 vec4 layer=texture(surfaceTex,sampleUV,surfaceSoft*.064);
 vec2 edge=min(sampleUV,1.-sampleUV);
 float coverageMask=step(0.,min(edge.x,edge.y))*(1.-texture(surfaceMask,uv).a);
 float tone=lum(layer.rgb);
 float lightBlend=smoothstep(.08,.52,tone);
 if(surfaceHue>0.)layer.rgb=tone*(.24+1.12*hue(surfaceHue/360.));
 layer.rgb=mix(vec3(lum(layer.rgb)),layer.rgb,1.+surfaceSat*.01);
 layer.rgb+=vec3(surfaceTemp,-surfaceTint,-surfaceTemp)*.005;
 layer.rgb=clamp((layer.rgb-.5)*(1.+surfaceContrast*.01)+.5,0.,1.);
 float alpha=clamp(layer.a*exp2(surfaceLight*.023),0.,1.)*surfaceOpacity*.01*coverageMask;
 vec3 screenTone=c+(1.-c)*layer.rgb;
 c=mix(c,mix(c*layer.rgb,screenTone,lightBlend),alpha);
}
if(filmControls.w>0.) c=mix(clamp(c,0.,1.),original.rgb,filmControls.w);
if(mixPreview>=0.) c=mix(vec3(lum(c)*.23),mix(c*1.15+.12,vec3(.35,.96,1.),.42),sqrt(coverage));
if(focusOverlay>.5 && lens && hasDepth>.5)highlighted=1.-defocus(p);
result=vec4(mix(c,vec3(1.,.04,.32),highlighted*.55),original.a);
}
