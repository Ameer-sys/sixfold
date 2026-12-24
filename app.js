/* SIXFOLD. Volumes are real scans, ray-marched and fitted to live landmarks. See README for data credits. */
const CFG={maxWidth:1280,vol:.75,lib:'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0',mp:'https://storage.googleapis.com/mediapipe-models/'};
const LAYERS=['Surface','X-ray','Skeleton','Brain','Section'];
const MENU=[{id:'identify',n:'Identify'},{id:'xray',n:'X-ray',s:1},{id:'skeleton',n:'Skeleton',s:2},{id:'brain',n:'Brain',s:3},{id:'section',n:'Section',s:4.4},{id:'vitals',n:'Vitals'}];
// voice words, lowercase
const WORDS=[[['x ray','xray','x rays'],'xray'],[['skeleton','bones'],'skeleton'],[['brain'],'brain'],[['section','slice'],'section'],[['identify','who am i','labels'],'identify'],[['vitals','pulse','heart rate'],'vitals'],[['deeper'],'deeper'],[['shallower','go up'],'shallower'],[['surface','go back','reset'],'surface'],[['scan','scan me','scan again'],'scan']];

const $=s=>document.getElementById(s),clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),lerp=(a,b,t)=>a+(b-a)*t,ss=(a,b,x)=>{x=clamp((x-a)/(b-a));return x*x*(3-2*x)};
const V={s:(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],a:(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k],k:(a,k)=>[a[0]*k,a[1]*k,a[2]*k],d:(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],x:(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],l:a=>Math.hypot(...a),n:a=>{const l=Math.hypot(...a)||1;return[a[0]/l,a[1]/l,a[2]/l]}};
const view=$('view'),video=$('cam');
let W=1280,H=720,ASP=16/9,U=1,T=0,mode='attract';
// depth: 0..4 are layers, 4..5 moves the section plane front to back
const S={s:0,goal:0,from:0,to:0,sweep:2,scan:-1,identify:false,vitals:false,log:'',logT:-9,mic:0};
const trk={face:null,pose:null,hands:[],head:null,torso:null,faceT:-9,poseT:-9};

/* -------------------------------------------------------------------- gl */
const gl=view.getContext('webgl2',{antialias:false,alpha:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
if(!gl){$('err').hidden=false;$('err').textContent='This browser has no WebGL2. Open Sixfold in a current version of Chrome or Edge.';throw new Error('no webgl2')}
gl.getExtension('EXT_color_buffer_float');gl.getExtension('EXT_color_buffer_half_float');gl.getExtension('EXT_float_blend');
const VS=`#version 300 es
out vec2 uv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,0,1);}`;
const HEAD=`#version 300 es
precision highp float;precision highp sampler3D;in vec2 uv;uniform float uT,uAsp;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
`;
const BOX=`uniform sampler3D uVol;uniform mat3 uM;uniform vec3 uO,uDim;uniform float uMm,uExt;
bool box(vec3 o,vec3 d,out float a,out float b){vec3 lo=vec3(0.,0.,-uExt),i=1./(d+vec3(1e-7)),x=(lo-o)*i,y=(vec3(1)-o)*i,n=min(x,y),f=max(x,y);a=max(max(n.x,n.y),n.z);b=min(min(f.x,f.y),f.z);return b>a;}
`;
// One march gives both the radiograph (absorption) and the first dense surface.
const FS_VOL=HEAD+BOX+`
layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;uniform float uIso,uK,uN;uniform int uKind;
float S(vec3 p){return texture(uVol,p).r;}
float edge(vec3 p){vec3 e=smoothstep(vec3(0.),vec3(.03),p)*smoothstep(vec3(1.),vec3(.97),p);return e.x*e.y*(uExt>0.?mix(smoothstep(.40,.30,abs(p.x-.5)),1.,smoothstep(.02,.22,p.z))*smoothstep(-uExt,-uExt*.7,p.z)*smoothstep(1.,.985,p.z)*mix(smoothstep(.50,.36,p.y),1.,smoothstep(-.01,.015,p.z))*mix(smoothstep(.02,.10,p.y),1.,smoothstep(.05,.25,p.z)):(uIso>.55?smoothstep(0.,.03,p.z)*smoothstep(1.,.90,p.z):e.z));}
void main(){o0=vec4(0);o1=vec4(0);vec3 P=vec3(uv.x*uAsp,uv.y,0.),O=uM*P+uO,D=uM*vec3(0,0,-1);float a,b;if(!box(O,D,a,b))return;
 float st=(b-a)/uN,mm=st/uMm,t=a+st*h1(gl_FragCoord.xy+fract(uT));float A=0.,hit=0.;bool got=false;
 for(int i=0;i<220;i++){if(t>b)break;vec3 p=O+D*t;float v=S(p)*edge(p);
  if(uKind==0){float hu=v*2400.-1000.;A+=(smoothstep(110.,240.,hu)*(1.+hu/420.)+clamp((hu+1000.)/1000.,0.,1.1)*.33)*mm;}
  if(!got&&v>uIso){float lo=t-st,hi=t;for(int k=0;k<5;k++){float m=(lo+hi)*.5;if(S(O+D*m)>uIso)hi=m;else lo=m;}hit=hi;got=true;if(uKind!=0)break;}
  t+=st;}
 o1=vec4(A*.0137,0,0,1);
 if(got){vec3 p=O+D*hit,e=1.3/uDim;
  vec3 g=vec3(S(p+vec3(e.x,0,0))-S(p-vec3(e.x,0,0)),S(p+vec3(0,e.y,0))-S(p-vec3(0,e.y,0)),S(p+vec3(0,0,e.z))-S(p-vec3(0,0,e.z)))/(2.*e);
  vec3 n=-normalize(transpose(uM)*g+1e-6);if(n.z<0.)n.z*=-.2;n=normalize(n);
  float ao=0.;for(int i=1;i<=6;i++){float r=float(i)*(uKind==1?1.5:2.2);vec3 q=p+uM*(normalize(n+vec3(.0,.0,.55))*r*uMm);ao+=smoothstep(uIso*.55,uIso*1.15,S(q))/float(i);}ao=exp(-ao*1.15);
  vec3 L=normalize(vec3(-.45,.65,.62)),L2=normalize(vec3(.75,.05,.45)),Hh=normalize(L+vec3(0,0,1));
  float df=max(dot(n,L),0.),f2=max(dot(n,L2),0.),sp=max(dot(n,Hh),0.),fr=pow(clamp(1.-n.z,0.,1.),3.);vec3 c;
  float in1=S(p-uM*(n*2.2*uMm)),in2=S(p-uM*(n*4.5*uMm));
  if(uKind==0){vec3 al=mix(vec3(.50,.36,.23),vec3(.83,.75,.60),smoothstep(uIso,uIso+.28,in1));al*=.86+.28*smoothstep(uIso,1.,in2);c=al*(df*1.15*mix(.45,1.,ao)+f2*.22+.13*ao)+vec3(1.,.95,.85)*pow(sp,34.)*.13*ao;}
  else{float gy=smoothstep(.50,.78,in1);vec3 al=mix(vec3(.42,.13,.11),vec3(.80,.55,.48),gy);al=mix(al,vec3(.86,.70,.60),smoothstep(.72,.9,in2)*.5);c=al*(df*1.1*mix(.25,1.,ao)+f2*.18+.10*ao)+vec3(1.,.93,.9)*(pow(sp,70.)*.55+pow(sp,14.)*.07)*ao+vec3(.5,.12,.08)*fr*.12;}
  float ed=edge(p);o0=vec4(c,1.)*smoothstep(0.,.5,ed);}
}`;
const FS_CRYO=HEAD+BOX+`
out vec4 o0;uniform float uCut;
void main(){o0=vec4(0);vec3 O=uM*vec3(uv.x*uAsp,uv.y,0.)+uO,D=uM*vec3(0,0,-1);float a,b;if(!box(O,D,a,b))return;
 float tc=(uCut-O.y)/D.y;float s=max(a,tc);if(D.y>0.)return;vec4 v=texture(uVol,O+D*s);
 if(tc>=a&&v.a>.5){vec3 c=pow(v.rgb,vec3(2.1));vec3 p=O+D*s;vec2 e=1./uDim.xz;float gx=texture(uVol,p+vec3(e.x,0,0)).g-texture(uVol,p-vec3(e.x,0,0)).g,gy=texture(uVol,p+vec3(0,0,e.y)).g-texture(uVol,p-vec3(0,0,e.y)).g;
  vec3 n=normalize(vec3(-gx*1.6,-gy*1.6,1.));float sp=pow(max(dot(n,normalize(vec3(-.3,.5,.9))),0.),40.);c=c*1.45*(.85+.25*dot(n,normalize(vec3(-.5,.6,.7))))+vec3(1.,.95,.9)*sp*.05*step(.12,v.g);
  o0=vec4(c,1.)*smoothstep(0.,.07,p.z);return;}
 float st=(b-s)/130.;for(int i=0;i<130;i++){s+=st;if(s>b)break;vec3 p=O+D*s;v=texture(uVol,p);if(v.a>.5){vec3 e=2./uDim;
   vec3 g=vec3(texture(uVol,p+vec3(e.x,0,0)).a-texture(uVol,p-vec3(e.x,0,0)).a,texture(uVol,p+vec3(0,e.y,0)).a-texture(uVol,p-vec3(0,e.y,0)).a,texture(uVol,p+vec3(0,0,e.z)).a-texture(uVol,p-vec3(0,0,e.z)).a)/(2.*e);
   vec3 n=-normalize(transpose(uM)*g+1e-6);float l=max(dot(n,normalize(vec3(-.45,.65,.62))),0.)*.75+max(dot(n,normalize(vec3(.75,.05,.45))),0.)*.2+.08;o0=vec4(vec3(.36,.30,.26)*l,1.)*smoothstep(0.,.07,p.z);return;}}
}`;
const VS_B=`#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;uniform mat3 uR;uniform vec3 uQ;uniform float uAsp,uSc,uShr;out vec3 vn;out float vz;
void main(){vec3 q=uR*((p*uSc)-n*uShr)+uQ;vn=uR*n;vz=q.z;gl_Position=vec4(q.x/uAsp*2.-1.,q.y*2.-1.,clamp(-q.z*.5,-.99,.99),1.);}`;
const FS_BX=`#version 300 es
precision highp float;in vec3 vn;in float vz;out vec4 o;uniform float uW,uDet;void main(){o=vec4((gl_FrontFacing==(uDet>0.)?vz:-vz)*uW,0,0,0);}`;
const FS_BS=`#version 300 es
precision highp float;in vec3 vn;in float vz;out vec4 o;void main(){vec3 n=normalize(vn);if(n.z<0.)n=-n;vec3 L=normalize(vec3(-.45,.65,.62));float d=max(dot(n,L),0.),f=max(dot(n,normalize(vec3(.75,.05,.45))),0.),s=max(dot(n,normalize(L+vec3(0,0,1))),0.);
 vec3 a=mix(vec3(.55,.42,.29),vec3(.83,.75,.60),smoothstep(.15,.8,n.z));o=vec4(a*(d*1.1+f*.2+.10)+vec3(1.,.95,.85)*pow(s,34.)*.12,1.);}`;
const FS_MAIN=HEAD+`
out vec4 o;uniform sampler2D uV,uMk,uHc,uHx,uTc,uTx,uBx,uBs,uBr,uCr;uniform float uDemo,uD0,uD1,uSweep,uLine,uLineOn,uFocus;
float mk(vec2 p){return uDemo>.5?texture(uV,p).a:smoothstep(.3,.7,textureLod(uMk,p,0.).r);}
float mb(vec2 p,float l){if(uDemo>.5)return texture(uV,p).a;vec2 d=exp2(l)/vec2(textureSize(uMk,0))*.6;return (textureLod(uMk,p,l).r*2.+textureLod(uMk,p+d,l).r+textureLod(uMk,p-d,l).r+textureLod(uMk,p+d*vec2(1,-1),l).r+textureLod(uMk,p+d*vec2(-1,1),l).r)/6.;}
float lum(vec3 c){return dot(c,vec3(.25,.65,.1));}
vec3 V,E;float M,Mb,Ab,Gh;
vec3 film(float a){float f=1.-exp(-a);f=pow(f,1.25);return mix(vec3(.30,.40,.50),vec3(.93,.97,1.),f)*f*1.12;}
vec3 layer(int i){
 if(i==0)return V;
 if(i==1)return mix(E,vec3(.004,.006,.009)+film(Ab*1.08)+lum(V)*vec3(.10,.115,.13)*M,max(M,smoothstep(.0,.25,Ab)*Mb));
 vec3 flesh=mix(E,V*.05+lum(V)*vec3(.07,.075,.08)+vec3(.10,.12,.14)*Gh,M);
 if(i==2){vec4 t=texture(uTc,uv)*Mb,h=texture(uHc,uv)*Mb,b=texture(uBs,uv);vec3 c=flesh*(1.-t.a)+t.rgb;c=c*(1.-h.a)+h.rgb;return c*(1.-b.a)+b.rgb;}
 if(i==3){vec4 b=texture(uBr,uv);vec3 c=mix(E,film(Ab*.8)*.40+lum(V)*.03*M,max(M,0.));return c*(1.-b.a*.94)+b.rgb;}
 vec4 c=texture(uCr,uv);return mix(E*.6,film(Ab*.55)*.16,M*(1.-c.a))*(1.-c.a)+c.rgb;}
vec3 at(float d){int i=int(floor(d));float f=fract(d);f=f*f*(3.-2.*f);if(i>=4)return layer(4);if(f<.004)return layer(i);return mix(layer(i),layer(i+1),f);}
void main(){V=pow(texture(uV,uv).rgb,vec3(uDemo>.5?1.:2.2));M=mk(uv);Mb=smoothstep(.10,.5,mb(uv,2.));
 float l=lum(V);V=mix(vec3(l),V,.88)*vec3(.97,1.,1.02);Gh=M*pow(clamp(1.-mb(uv,2.6),0.,1.),1.3)*2.;
 E=(vec3(l)*.7+V*.3)/(1.+5.*l)*.085;
 float soft=M*(.16+.30*smoothstep(.4,1.,mb(uv,4.)));float hx=texture(uHx,uv).r*Mb*.80,tx=texture(uTx,uv).r*Mb;
 Ab=max(max(hx,tx),max(hx+tx-.55,soft))+max(texture(uBx,uv).r,0.);
 float w=smoothstep(uSweep-.012,uSweep+.012,uv.y);vec3 c=uD0==uD1?at(uD1):mix(at(uD0),at(uD1),w);
 float ln=(uv.y-uLine);if(uLineOn>.01){float bd=smoothstep(.075,.055,abs(ln));if(bd>0.&&uD1<.5)c=mix(c,layer(1)*1.15,bd*uLineOn*max(M,.0));
  float body=.25+.75*Mb;c+=vec3(1.,.36,.18)*(exp(-abs(ln)*900.)*1.5+exp(-abs(ln)*55.)*.10)*uLineOn*body;}
 if(uD0!=uD1){float q=abs(uv.y-uSweep);c+=vec3(1.,.36,.18)*(exp(-q*900.)*1.2+exp(-q*60.)*.07)*(.25+.75*Mb);}
 o=vec4(c,1.);}`;
const FS_CLAY=HEAD+`out vec4 o;uniform sampler2D uHx,uTx;void main(){float h=texture(uHx,uv).r,t=texture(uTx,uv).r;float v=length((uv-vec2(.5,.62))*vec2(uAsp,1.));vec3 bg=vec3(.030,.033,.036)*exp(-v*v*2.2)+.003;float x=h+t,m=smoothstep(.03,.12,x);vec3 c=mix(bg,vec3(.05,.058,.066)+vec3(.13,.15,.17)*(1.-exp(-x*.55)),m);o=vec4(c,m);}`;
const FS_BLUR=HEAD+`out vec4 o;uniform sampler2D uX;uniform vec2 uD;void main(){vec3 s=vec3(0);float w=0.;for(int i=-4;i<=4;i++){float g=exp(-float(i*i)/7.);s+=min(texture(uX,uv+uD*float(i)).rgb,vec3(6.))*g;w+=g;}o=vec4(s/w,1.);}`;
const FS_OUT=HEAD+`out vec4 o;uniform sampler2D uX,uB1,uB2,uH;uniform vec4 uP[3];uniform float uRad;
float rr(vec2 p,vec4 r){vec2 c=r.xy+r.zw*.5,q=abs(p-c)-r.zw*.5+uRad;return length(max(q,0.))+min(max(q.x,q.y),0.)-uRad;}
void main(){vec3 c=texture(uX,uv).rgb;c+=max(texture(uB1,uv).rgb-.75,0.)*.30;vec2 p=vec2(uv.x*uAsp,uv.y);
 for(int i=0;i<3;i++){if(uP[i].z<=0.)continue;float d=rr(p,uP[i]);float in1=smoothstep(.0012,-.0012,d);if(in1>0.)c=mix(c,texture(uB2,uv).rgb*.38+vec3(.006,.008,.010),in1*.93);c+=vec3(.16)*smoothstep(.0016,.0,abs(d+.0008));}
 c=c*(1.+c*.12)/(1.+c*.42);c=pow(clamp(c,0.,1.),vec3(1./2.2));vec2 v=uv-.5;c*=1.-dot(v,v)*.45;
 c+=(h1(uv*911.+fract(uT*.7))-.5)*.022;vec4 h=texture(uH,uv);c=c*(1.-h.a)+h.rgb;o=vec4(c,1.);}`;
function prog(vs,fs){const p=gl.createProgram();for(const[t,s]of[[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){const h=gl.createShader(t);gl.shaderSource(h,s);gl.compileShader(h);if(!gl.getShaderParameter(h,gl.COMPILE_STATUS)&&!gl.isContextLost())throw new Error(gl.getShaderInfoLog(h));gl.attachShader(p,h)}
 gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));const u={};for(let i=0,n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i<n;i++){const a=gl.getActiveUniform(p,i);u[a.name.replace('[0]','')]=[gl.getUniformLocation(p,a.name),a.type,a.size]}return{p,u}}
const P={vol:prog(VS,FS_VOL),cryo:prog(VS,FS_CRYO),bx:prog(VS_B,FS_BX),bs:prog(VS_B,FS_BS),main:prog(VS,FS_MAIN),clay:prog(VS,FS_CLAY),blur:prog(VS,FS_BLUR),out:prog(VS,FS_OUT)};
const EMPTY=gl.createVertexArray();gl.bindVertexArray(EMPTY);
function tex(min=gl.LINEAR,tg=gl.TEXTURE_2D){const t=gl.createTexture();gl.bindTexture(tg,t);for(const k of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R])if(k!==gl.TEXTURE_WRAP_R||tg===gl.TEXTURE_3D)gl.texParameteri(tg,k,gl.CLAMP_TO_EDGE);gl.texParameteri(tg,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(tg,gl.TEXTURE_MIN_FILTER,min);return t}
const RTS=[];
function target(w,h,n=1,depth){w=Math.max(4,w|0);h=Math.max(4,h|0);const f=gl.createFramebuffer(),t=[];for(let i=0;i<n;i++){t.push(tex());gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,w,h,0,gl.RGBA,gl.HALF_FLOAT,null)}gl.bindFramebuffer(gl.FRAMEBUFFER,f);t.forEach((x,i)=>gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0+i,gl.TEXTURE_2D,x,0));gl.drawBuffers(t.map((_,i)=>gl.COLOR_ATTACHMENT0+i));let rb;if(depth){rb=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,rb);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,w,h);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,rb)}const r={f,t,w,h,rb};RTS.push(r);clear(r);return r}
function clear(r){gl.bindFramebuffer(gl.FRAMEBUFFER,r.f);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|(r.rb?gl.DEPTH_BUFFER_BIT:0));r.on=false}
function setU(pr,o){for(const k in o){const u=pr.u[k];if(!u)continue;const[l,t,n]=u,v=o[k];if(t===gl.FLOAT)gl.uniform1f(l,v);else if(t===gl.INT)gl.uniform1i(l,v);else if(t===gl.FLOAT_MAT3)gl.uniformMatrix3fv(l,false,v);else gl[t===gl.FLOAT_VEC2?'uniform2fv':t===gl.FLOAT_VEC3?'uniform3fv':'uniform4fv'](l,v)}}
function pass(pr,dst,texs,uni){gl.useProgram(pr.p);gl.bindVertexArray(EMPTY);gl.bindFramebuffer(gl.FRAMEBUFFER,dst?dst.f:null);gl.viewport(0,0,dst?dst.w:W,dst?dst.h:H);let i=0;for(const k in texs){if(!pr.u[k])continue;gl.activeTexture(gl.TEXTURE0+i);const t=texs[k];gl.bindTexture(t.d3?gl.TEXTURE_3D:gl.TEXTURE_2D,t.d3||t);gl.uniform1i(pr.u[k][0],i++)}setU(pr,{uT:T%60,uAsp:ASP,...uni});gl.activeTexture(gl.TEXTURE0);gl.drawArrays(gl.TRIANGLES,0,3);if(dst)dst.on=true}
const tV=tex(),tM=tex(gl.LINEAR_MIPMAP_LINEAR),tH=tex();gl.bindTexture(gl.TEXTURE_2D,tM);gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,1,1,0,gl.RED,gl.UNSIGNED_BYTE,new Uint8Array([0]));gl.generateMipmap(gl.TEXTURE_2D);
const hudC=document.createElement('canvas'),g=hudC.getContext('2d');let R={};
function resize(w,h){const k=Math.min(1,CFG.maxWidth/Math.max(w,h));W=Math.round(w*k/2)*2;H=Math.round(h*k/2)*2;ASP=W/H;U=Math.min(H/720,W/900);view.width=W;view.height=H;hudC.width=W;hudC.height=H;while(RTS.length){const r=RTS.pop();r.t.forEach(t=>gl.deleteTexture(t));gl.deleteFramebuffer(r.f);r.rb&&gl.deleteRenderbuffer(r.rb)}
 const v=CFG.vol,q=(d)=>[W/d,H/d];R={head:target(W*v,H*v,2),torso:target(W*v,H*v,2),brain:target(W*v,H*v,2),cryo:target(W,H),bx:target(W,H),bs:target(W,H,1,true),scene:target(W,H),clay:target(W,H),a:target(...q(4)),b:target(...q(4)),c:target(...q(14)),d:target(...q(14))};layout()}

/* ----------------------------------------------------------------- assets */
// anchor: voxel of the point between the eyes (or shoulders); w/h: voxels between tragions and from eyes to chin
const VOL={head:{dim:[185,232,256],mm:.96,c:[92,192,122],w:146,h:112},torso:{dim:[219,153,220],mm:1.733,c:[120.5,56,200],w:159},brain:{dim:[161,200,170],lo:[18,29,96],hi:[166,207,246]},cryo:{dim:[196,240,256],mm:1,c:[98,196,148],w:150,h:121}};
let bones=[],loaded=0;const NEED=['head','torso','brain','bones','cryo'];const loadMsg=()=>{if(mode==='attract'&&!$('start').disabled)$('status').textContent=loaded<NEED.length?`Loading scan data, ${loaded} of ${NEED.length}`:''};
async function bin(n){const r=await fetch('assets/'+n+'.bin');if(!r.ok)throw new Error(n);const b=new Uint8Array(await r.arrayBuffer());return b[0]===31&&b[1]===139?new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()):b}
function vol3(v,d,fmt){const t=tex(gl.LINEAR,gl.TEXTURE_3D);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);if(fmt==='rgba')gl.texImage3D(gl.TEXTURE_3D,0,gl.RGBA8,...d,0,gl.RGBA,gl.UNSIGNED_BYTE,v);else gl.texImage3D(gl.TEXTURE_3D,0,gl.R8,...d,0,gl.RED,gl.UNSIGNED_BYTE,v);return{d3:t}}
const img=async u=>{const i=new Image();i.src='assets/'+u;await i.decode();return i};
const ready=Promise.all([...['head','torso','brain'].map(async n=>{const v=await bin(n);VOL[n].t=vol3(v,VOL[n].dim);if(n==='head'){gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_WRAP_R,gl.MIRRORED_REPEAT)}loaded++;loadMsg()}),
 (async()=>{const b=await bin('bones'),n=new DataView(b.buffer,b.byteOffset).getUint32(0,true),h=JSON.parse(new TextDecoder().decode(b.subarray(4,4+n))),base=4+n;bones=h.map(o=>{const va=gl.createVertexArray();gl.bindVertexArray(va);const vb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,b.subarray(base+o.o,base+o.o+o.v*12),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.SHORT,true,12,0);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.BYTE,true,12,6);const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,b.subarray(base+o.o+o.v*12,base+o.o+o.v*12+o.i*2),gl.STATIC_DRAW);gl.bindVertexArray(EMPTY);return{...o,va}});loaded++;loadMsg()})(),
 (async()=>{const[a,m]=await Promise.all([img('cryo.webp'),img('cryo-mask.webp')]);const[X,Y,Z]=VOL.cryo.dim,C=16;const c=document.createElement('canvas');c.width=X*C;c.height=Z;const k=c.getContext('2d',{willReadFrequently:true}),out=new Uint8Array(X*Y*Z*4);
  for(let r=0;r*C<Y;r++){k.drawImage(a,0,-r*Z);const p=k.getImageData(0,0,X*C,Z).data;k.drawImage(m,0,-r*Z);const q=k.getImageData(0,0,X*C,Z).data;for(let j=0;j<C&&r*C+j<Y;j++){const y=r*C+j;for(let z=0;z<Z;z++){let s=((Z-1-z)*X*C+j*X)*4,d=(z*Y+y)*X*4;for(let x=0;x<X;x++,s+=4,d+=4){out[d]=p[s];out[d+1]=p[s+1];out[d+2]=p[s+2];out[d+3]=q[s]}}}await new Promise(f=>setTimeout(f))}
  VOL.cryo.t=vol3(out,[X,Y,Z],'rgba');loaded++;loadMsg()})()]);
ready.then(()=>{S.ready=true},e=>{console.error(e);$('err').hidden=false;$('err').textContent=location.protocol==='file:'?'Open this through a local server, not as a file. In the project folder, run: python -m http.server 8000':'The scan data did not load. Check your connection, then reload.'});

/* ------------------------------------------------------- fitting to the body */
// All 3D points: x 0..ASP, y up 0..1, z toward the viewer.
function volM(f,v,sub){const D=v.dim,m=new Float32Array(9),rows=[V.k(f.ex,1/f.sx),V.k(f.ez,1/f.sz),V.k(f.ey,1/f.sy)];let c=[...v.c],dim=D;
 if(sub){c=[0,1,2].map(i=>v.c[i]-sub.lo[i]);dim=[0,1,2].map(i=>sub.hi[i]-sub.lo[i])}
 const o=[0,0,0];for(let r=0;r<3;r++){for(let k=0;k<3;k++)m[k*3+r]=rows[r][k]/dim[r];o[r]=(c[r]-V.d(rows[r],f.o))/dim[r]}return{uM:m,uO:o,uDim:sub?sub.dim:D}}
function headFrame(f){const mid=f.eye,ex=V.n(V.s(f.r,f.l));let ey=V.s(f.top,f.chin);ey=V.n(V.a(ey,ex,-V.d(ey,ex)));const ez=V.n(V.x(ex,ey));return{o:mid,ex,ey,ez,wid:V.l(V.s(f.r,f.l)),hgt:Math.max(.02,V.d(V.s(mid,f.chin),ey))}}
const scaled=(f,v)=>{const sx=f.wid/v.w,sy=v.h?f.hgt/v.h:sx;return{...f,sx,sy,sz:(sx+sy)/2}};
function bonePass(){const list=[];const N0=[0,0,1];
 const seg=(n,A,B,N,fl)=>{const b=bones.find(q=>q.n===n);if(!b)return;const d=V.s(B,A),L=V.l(d);if(L<.004)return;const y=V.k(d,1/L);let z=V.n(V.a(N,y,-V.d(N,y)));const x=V.k(V.x(y,z),fl);list.push({b,m:[...V.k(x,L),...V.k(y,L),...V.k(z,L)],q:A,L,det:fl})};
 for(const h of trk.hands){if(!h.p3)continue;const p=h.p3,fl=h.side==='Right'?-1:1,E1=V.s(p[5],p[0]),E2=V.s(p[17],p[0]);const N=V.k(V.n(V.x(E1,E2)),fl);h.N=N;
  const S0=(V.l(E1)+V.l(E2))/2,b=bones.find(q=>q.n==='palm');if(b)list.push({b,m:[...E1,...E2,...V.k(N,S0)],q:p[0],L:S0,det:fl});
  for(const q of bones)if(q.a>0&&q.b>0){const e=q.n.endsWith('d')||q.n==='t3';const A=p[q.a],B=e?V.a(p[q.a],V.s(p[q.b],p[q.a]),1.02):p[q.b];seg(q.n,A,B,q.n[0]==='t'?V.n(V.a(N,V.n(V.s(p[5],p[17])),.8)):N,fl)}}
 const ps=trk.pose;if(ps&&T-trk.poseT<.6)for(const[sh,el,wr,side]of[[11,13,15,'Left'],[12,14,16,'Right']]){const fl=side==='Right'?-1:1,h=trk.hands.find(q=>q.side===side);if(ps[el][3]<.5)continue;const s=ps[sh],e=ps[el],w=h?.p3?h.p3[0]:ps[wr];seg('hum',s,e,N0,fl);if(h?.p3||ps[wr][3]>.5)seg('fore',e,[w[0],w[1],e[2]+(ps[wr][2]-e[2])],h?.N||N0,fl)}
 for(const r of[R.bx,R.bs])clear(r);if(!list.length)return;const mm=(trk.head?.wid||.2)/140;
 const draw=(pr,o,shr,w)=>{gl.bindVertexArray(o.b.va);const sm=shr*mm/Math.max(o.L,1e-3);setU(pr,{uR:new Float32Array(o.m),uQ:o.q.slice(0,3),uAsp:ASP,uSc:o.b.s,uShr:sm,uW:w,uDet:o.det});gl.drawElements(gl.TRIANGLES,o.b.i,gl.UNSIGNED_SHORT,0)};
 gl.useProgram(P.bx.p);gl.bindFramebuffer(gl.FRAMEBUFFER,R.bx.f);gl.viewport(0,0,W,H);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);const k=.062/mm;
 for(const o of list){const big=o.b.n==='fore'||o.b.n==='hum';draw(P.bx,o,0,k*(big?.75:1));draw(P.bx,o,big?2.2:1.1,-k*(big?.45:.62))}gl.disable(gl.BLEND);
 gl.useProgram(P.bs.p);gl.bindFramebuffer(gl.FRAMEBUFFER,R.bs.f);gl.enable(gl.DEPTH_TEST);for(const o of list)draw(P.bs,o,0,0);gl.disable(gl.DEPTH_TEST);gl.bindVertexArray(EMPTY)}

/* ----------------------------------------------------------------- render */
function render(src){
 const demo=mode!=='live',hf=trk.head,tf=trk.torso;
 const need=i=>[S.from,S.to].some(d=>Math.min(d,4)>i-1&&Math.min(d,4)<i+1),line=S.scan>=0;const xr=demo||need(1)||need(3)||need(4)||line,sk=need(2);
 const N=CFG.vol>.6?190:120,V1=(v,r,f,iso,kind,ext,sub)=>{if(!v.t||!f){if(r.on)clear(r);return}pass(P.vol,r,{uVol:v.t},{...volM(f,sub?VOL.head:v,sub),uMm:f.sx/(sub?.96:v.mm),uIso:iso,uKind:kind,uExt:ext,uN:N})};
 const hs=hf&&scaled(hf,VOL.head),ts=tf&&{...tf,sx:tf.wid/VOL.torso.w,sy:tf.wid/VOL.torso.w,sz:tf.wid/VOL.torso.w};
 if(xr||sk){V1(VOL.head,R.head,hs,.545,0,.27);V1(VOL.torso,R.torso,ts,.60,0,0)}
 if(need(3))V1(VOL.brain,R.brain,hs,.40,1,0,VOL.brain);
 if(need(4)&&VOL.cryo.t&&hf){const f=scaled(hf,VOL.cryo);pass(P.cryo,R.cryo,{uVol:VOL.cryo.t},{...volM(f,VOL.cryo),uMm:f.sx,uExt:0,uCut:lerp(204,8,clamp(S.s-4,0,1))/240})}else if(R.cryo.on)clear(R.cryo);
 if(xr||sk)bonePass();
 if(demo){pass(P.clay,R.clay,{uHx:R.head.t[1],uTx:R.torso.t[1]},{})}else if(src){gl.bindTexture(gl.TEXTURE_2D,tV);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src)}
 const ln=scanLine();
 pass(P.main,R.scene,{uV:demo?R.clay.t[0]:tV,uMk:tM,uHc:R.head.t[0],uHx:R.head.t[1],uTc:R.torso.t[0],uTx:R.torso.t[1],uBx:R.bx.t[0],uBs:R.bs.t[0],uBr:R.brain.t[0],uCr:R.cryo.t[0]},{uDemo:demo?1:0,uD0:Math.min(S.from,4),uD1:Math.min(S.to,4),uSweep:S.sweep,uLine:ln.y,uLineOn:ln.a});
 pass(P.blur,R.a,{uX:R.scene.t[0]},{uD:[1.3/R.a.w,0]});pass(P.blur,R.b,{uX:R.a.t[0]},{uD:[0,1.3/R.a.h]});pass(P.blur,R.c,{uX:R.b.t[0]},{uD:[1.4/R.c.w,0]});pass(P.blur,R.d,{uX:R.c.t[0]},{uD:[0,1.4/R.c.h]});
 hud();gl.bindTexture(gl.TEXTURE_2D,tH);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,hudC);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
 const pr=new Float32Array(12);if(panelsOn())[menu,rail,vit].forEach((p,i)=>{if(p.on())pr.set([p.x/H,1-(p.y+p.h)/H,p.w/H,p.h/H],i*4)});
 pass(P.out,null,{uX:R.scene.t[0],uB1:R.b.t[0],uB2:R.d.t[0],uH:tH},{uP:pr,uRad:5*U/H})}

/* ------------------------------------------------------------ scan + depth */
const SCAN=5.2;
function scanLine(){const t=S.scan;if(t<0)return{y:0,a:0};const y=t<2.4?lerp(1.02,-.02,ss(.4,2.4,t)):lerp(-.02,1.02,ss(2.5,4.4,t));return{y,a:ss(.1,.5,t)*(1-ss(4.3,4.7,t))}}
const seen=y=>{const t=S.scan;return t<0||t>=4.4||t>2.5||(t>.4&&1-y/H>scanLine().y)};
function scan(){S.scan=0;S.identify=true;jump(0);say('Scanning.');note('Scanning');sfx.scan()}
function jump(s){if(Math.abs(s-S.goal)<.01&&S.sweep>1.5)return;S.from=S.s;S.goal=S.to=S.s=s;S.sweep=1.05;S.sweeping=true;sfx.sweep()}
function dial(s){s=clamp(s,0,5);S.sweeping=false;S.sweep=2;const a=layerOf(S.s);S.s=S.goal=S.from=S.to=s;const b=layerOf(s);if(a!==b){sfx.tick();note(LAYERS[b])}}
const layerOf=s=>Math.min(4,Math.round(s));
function act(id){const m=MENU.find(q=>q.id===id);sfx.click();if(id==='identify')S.identify=!S.identify;else if(id==='vitals'){S.vitals=!S.vitals;if(S.vitals)say('Reading your pulse from skin colour. Hold still.')}else if(isOn(m)){jump(0);note('Surface')}else{jump(m.s);note(m.n);say({xray:'X-ray.',skeleton:'Skeleton.',brain:'Brain.',section:'Section view.'}[id])}}
const isOn=m=>m.id==='identify'?S.identify:m.id==='vitals'?S.vitals:layerOf(S.goal)===Math.round(Math.min(m.s,4));
const note=t=>{S.log=t;S.logT=T};

/* -------------------------------------------------------------------- hud */
const INK='242,239,230',HOT='255,91,46';const ink=a=>`rgba(${INK},${a})`,hot=a=>`rgba(${HOT},${a})`;
const font=(s,w=500)=>g.font=`${w} ${s*U}px "Barlow Semi Condensed",system-ui,sans-serif`;
const menu={x:0,y:0,w:0,h:0,on:()=>true,t:'Layers'},rail={x:0,y:0,w:0,h:0,on:()=>true,t:'Depth'},vit={x:0,y:0,w:0,h:0,on:()=>S.vitals,t:'Pulse'};
function layout(){const u=U;Object.assign(menu,{w:176*u,h:(34+6*48+8)*u});Object.assign(rail,{w:172*u,h:430*u});Object.assign(vit,{w:270*u,h:158*u});menu.x=26*u;menu.y=(H-menu.h)/2-20*u;rail.x=W-rail.w-26*u;rail.y=(H-rail.h)/2-20*u;vit.x=26*u;vit.y=H-vit.h-22*u;if(vit.y<menu.y+menu.h+8*u)menu.y=Math.max(14*u,vit.y-menu.h-12*u)}
const panelsOn=()=>mode!=='attract'&&(S.scan<0||S.scan>4.4);
const btn=i=>({x:menu.x+8*U,y:menu.y+(34+i*48)*U,w:menu.w-16*U,h:44*U});
const track=()=>({x:rail.x+30*U,y0:rail.y+rail.h-26*U,y1:rail.y+58*U});
const sToY=s=>{const t=track();return lerp(t.y0,t.y1,s/5)};
const inR=(p,r,m=0)=>p.x>r.x-m&&p.x<r.x+r.w+m&&p.y>r.y-m&&p.y<r.y+r.h+m;
function txt(s,x,y,a=1,al='left'){g.textAlign=al;g.fillStyle=ink(a);g.fillText(s,x,y)}
function head(p){font(14);txt(p.t,p.x+14*U,p.y+22*U,.62);g.fillStyle=ink(p.drag?.9:.32);for(let i=0;i<3;i++)g.fillRect(p.x+p.w-(34-i*0)*U,p.y+(13+i*4)*U,20*U,1.2*U)}
function hud(){g.clearRect(0,0,W,H);g.lineWidth=Math.max(1,U);g.textBaseline='alphabetic';if(mode==='attract')return;
 drawFace();if(S.identify||S.scan>=0)drawLabels();
 if(panelsOn()){
  head(menu);MENU.forEach((m,i)=>{const b=btn(i),on=isOn(m),hv=hover===m.id;if(on){g.fillStyle=ink(.93);g.fillRect(b.x,b.y,b.w,b.h)}else if(hv){g.fillStyle=ink(.14);g.fillRect(b.x,b.y,b.w,b.h)}font(19,on?600:500);g.textAlign='left';g.fillStyle=on?'#0a0b0c':ink(hv?1:.86);g.fillText(m.n,b.x+10*U,b.y+28.5*U);if(on){g.fillStyle=hot(1);g.fillRect(b.x+b.w-15*U,b.y+b.h/2-3.5*U,7*U,7*U)}});
  head(rail);drawRail();if(S.vitals){head(vit);drawVitals()}}
 for(const h of trk.hands)if(h.cur)drawCursor(h);
 const a=1-ss(1.6,2.4,T-S.logT);if(a>0&&S.log){font(26);g.shadowColor='rgba(0,0,0,.9)';g.shadowBlur=8*U;txt(S.log,W/2,H-74*U,a,'center');g.shadowBlur=0}
 if(mode==='live'&&!trk.head){font(20);txt('Step into frame and face the camera',W/2,H-104*U,.9,'center')}}
function drawRail(){const t=track(),s=S.s;g.strokeStyle=ink(.35);g.beginPath();g.moveTo(t.x,t.y0);g.lineTo(t.x,t.y1);g.stroke();
 for(let i=0;i<=50;i++){const y=lerp(t.y0,t.y1,i/50),m=i%10===0&&i<50;g.strokeStyle=ink(m?.8:.26);g.beginPath();g.moveTo(t.x,y);g.lineTo(t.x+(m?13:6)*U,y);g.stroke();if(m){const k=i/10,on=layerOf(s)===k;font(16,on?600:500);txt(LAYERS[k],t.x+22*U,y+5*U,on?1:.55)}}
 const y=sToY(s);g.fillStyle=hot(1);g.beginPath();g.moveTo(t.x-3*U,y);g.lineTo(t.x-14*U,y-7*U);g.lineTo(t.x-14*U,y+7*U);g.fill();g.strokeStyle=hot(.95);g.beginPath();g.moveTo(t.x-3*U,y);g.lineTo(t.x+17*U,y);g.stroke();
 font(14);if(s>4){txt(Math.round(clamp(s-4)*196)+' mm behind the brow',rail.x+14*U,rail.y+42*U,.95)}else txt('Scroll up to go deeper',rail.x+14*U,rail.y+42*U,.6)}
function drawVitals(){const x=vit.x+14*U,y=vit.y;const v=pulse;if(mode!=='live'){font(16);txt('Needs a camera',x,y+60*U,.8);return}
 font(46);if(v.bpm&&v.ok){txt(String(Math.round(v.bpm)),x,y+74*U);const w=g.measureText(String(Math.round(v.bpm))).width;font(15);txt('beats per minute, estimated',x+w+8*U,y+74*U,.7)}else{font(17);txt(!trk.head?'Face not in view':v.n<8?`Acquiring, ${Math.ceil(8-v.n)} s left`:'Weak signal. Hold still in brighter light',x,y+66*U,.85)}
 const q=v.wave;if(q&&q.length>8){g.strokeStyle=hot(.95);g.lineWidth=1.6*U;g.beginPath();q.forEach((k,i)=>{const X=x+i/(q.length-1)*(vit.w-28*U),Y=y+106*U-k*15*U;i?g.lineTo(X,Y):g.moveTo(X,Y)});g.stroke();g.lineWidth=U}
 font(14);txt(`Blinks ${blink.n}   Read from skin colour, not medical`,x,y+146*U,.6)}
function drawFace(){const f=trk.face;if(!f||mode!=='live')return;const deep=Math.min(S.s,4);const a=S.scan>=0?1-ss(4.6,5.2,S.scan)*.75:S.identify&&deep<.6?.25:0;if(a<=0)return;const L=scanLine();
 for(let i=0;i<468;i++){const x=f[i][0]/ASP*W,y=(1-f[i][1])*H;if(!seen(y))continue;const d=Math.abs(1-y/H-L.y),h=L.a*Math.exp(-d*14);g.fillStyle=h>.25?hot(clamp(.4+h)):ink(.55*a);const s=(h>.25?2.1:1.3)*U;g.fillRect(x-s/2,y-s/2,s,s)}}
const px=p=>[p[0]/ASP*W,(1-p[1])*H];
function parts(){const o=[],h=trk.head,ps=trk.pose;const add=(n,v,p,side)=>{const q=px(p);if(q[0]>4&&q[0]<W-4&&q[1]>4&&q[1]<H-4)o.push({n,v,x:q[0],y:q[1],side})};
 if(!h)return o;const d=layerOf(S.s),up=V.a(h.o,h.ey,h.hgt*.95),live=mode==='live',m=live&&meas;
 if(d===3){add('Frontal lobe','',V.a(V.a(h.o,h.ey,h.hgt*.62),h.ex,-h.wid*.18),-1);add('Parietal lobe','',V.a(V.a(h.o,h.ey,h.hgt*.92),h.ex,h.wid*.2),1);add('Temporal lobe','',V.a(V.a(h.o,h.ey,h.hgt*.12),h.ex,h.wid*.34),1);return o}
 if(d===4)return o;const bone=d===2||d===1;
 add(bone?'Frontal bone':'Head',m?`turn ${m.yaw}°, tilt ${m.roll}°`:'',V.a(up,h.ex,h.wid*.12),1);
 if(live){add(bone?'Left orbit':'Left eye',m&&!bone?`${m.el}% open`:'',trk.el,-1);add(bone?'Right orbit':'Right eye',m&&!bone?`${m.er}% open`:'',trk.er,1);add(bone?'Mandible':'Mouth',m&&!bone?(m.mouth>12?'open':'closed'):'',bone?trk.chin:trk.mouth,-1)}else add('Mandible','',V.a(h.o,h.ey,-h.hgt*.9),-1);
 if(live&&m)add('Distance',`about ${m.cm} cm`,V.a(h.o,h.ey,-h.hgt*.38),1);
 if(ps&&T-trk.poseT<.6){add(bone?'Left clavicle':'Left shoulder',m&&m.sh!==null?`level ${m.sh}°`:'',ps[11],-1);add(bone?'Right clavicle':'Right shoulder','',ps[12],1);for(const[i,n,a,b,s]of[[13,'Left elbow',11,15,-1],[14,'Right elbow',12,16,1]])if(ps[i][3]>.55){const u1=V.s(ps[a],ps[i]),u2=V.s(ps[b],ps[i]);u1[2]*=.5;u2[2]*=.5;add(n,ps[b][3]>.5?Math.round(Math.acos(clamp(V.d(V.n(u1),V.n(u2)),-1,1))*57.3)+'°':'',ps[i],s)}}
 else if(!live&&trk.torso){const t=trk.torso;add('Clavicle','',V.a(t.o,t.ex,t.wid*.3),1);add('Sternum','',V.a(t.o,t.ey,-t.wid*.35),-1)}
 for(const q of trk.hands)if(q.p3)add(q.side+' hand',q.pinch?'pinch':`${q.count} finger${q.count===1?'':'s'}`,q.p3[9],q.p3[9][0]>h.o[0]?1:-1);return o}
function drawLabels(){const o=parts();for(const s of[-1,1]){const l=o.filter(q=>q.side===s&&seen(q.y)).sort((a,b)=>a.y-b.y);if(!l.length)continue;const hc=px(trk.head.o)[0],hw=trk.head.wid/ASP*W;let col=s>0?Math.max(hc+hw*1.05,...l.map(q=>q.x+34*U)):Math.min(hc-hw*1.05,...l.map(q=>q.x-34*U));const lim=s>0?(rail.x-W/2>0&&panelsOn()?rail.x:W)-128*U:(menu.x+menu.w<W/2&&panelsOn()?menu.x+menu.w:0)+128*U;col=s>0?Math.min(col,lim):Math.max(col,lim);let py=-99;
  for(const q of l){if(s*(col-q.x)<30*U){g.shadowColor='rgba(0,0,0,.85)';g.shadowBlur=5*U;g.strokeStyle=ink(.62);g.beginPath();g.arc(q.x,q.y,2.6*U,0,7);g.stroke();font(17,600);txt(q.n,q.x,q.y+24*U,1,'center');if(q.v){font(15);txt(q.v,q.x,q.y+40*U,.82,'center')}g.shadowBlur=0;continue}let y=Math.max(q.y-16*U,py+42*U);py=y;const kx=col-s*12*U;g.strokeStyle=ink(.62);g.beginPath();g.arc(q.x,q.y,2.6*U,0,7);g.stroke();g.beginPath();const a=Math.atan2(y-q.y,kx-q.x);g.moveTo(q.x+Math.cos(a)*3.4*U,q.y+Math.sin(a)*3.4*U);g.lineTo(kx,y);g.lineTo(col,y);g.stroke();
   g.shadowColor='rgba(0,0,0,.85)';g.shadowBlur=5*U;font(17,600);txt(q.n,col+s*5*U,y+(q.v?-1:5.5)*U,1,s>0?'left':'right');if(q.v){font(15);txt(q.v,col+s*5*U,y+15*U,.82,s>0?'left':'right')}g.shadowBlur=0}}}
function drawCursor(h){const c=h.cur,r=lerp(9,22,clamp((h.pd-.22)/.6))*U;g.shadowColor='rgba(0,0,0,.8)';g.shadowBlur=4*U;g.lineWidth=2*U;g.strokeStyle=h.pinch?hot(1):ink(.95);g.beginPath();g.arc(c.x,c.y,r,0,7);g.stroke();if(h.pinch){g.fillStyle=hot(1);g.beginPath();g.arc(c.x,c.y,3.4*U,0,7);g.fill()}g.shadowBlur=0;g.lineWidth=U}

/* --------------------------------------------------------------- pointers */
let hover=null;const grabs=new Map();
function hit(p,m){if(!panelsOn())return null;for(let i=0;i<MENU.length;i++)if(inR(p,btn(i),1.5*U))return{k:'btn',id:MENU[i].id};for(const q of[vit,rail,menu]){if(!q.on())continue;if(inR(p,{x:q.x,y:q.y,w:q.w,h:34*U},m))return{k:'drag',q}}
 if(inR(p,{x:rail.x,y:rail.y+34*U,w:rail.w,h:rail.h-34*U},m))return{k:'rail'};if(S.vitals&&inR(p,vit))return{k:'drag',q:vit};return null}
function down(id,p,m=0){const h=hit(p,m);if(!h)return;if(h.k==='btn'){act(h.id);return}if(h.k==='drag'){h.dx=p.x-h.q.x;h.dy=p.y-h.q.y;h.q.drag=true;sfx.tick()}else setRail(p);grabs.set(id,h)}
function setRail(p){const t=track();let s=clamp((t.y0-p.y)/(t.y0-t.y1))*5;for(let k=0;k<=3;k++)if(Math.abs(s-k)<.1)s=k;dial(s)}
function move(id,p){const h=grabs.get(id);if(!h)return;if(h.k==='drag'){h.q.x=clamp(p.x-h.dx,4,W-h.q.w-4);h.q.y=clamp(p.y-h.dy,4,H-h.q.h-4)}else setRail(p)}
function up(id){const h=grabs.get(id);if(h?.q)h.q.drag=false;grabs.delete(id)}
const mp=e=>{const r=view.getBoundingClientRect(),s=Math.min(r.width/W,r.height/H);return{x:(e.clientX-(r.width-W*s)/2)/s,y:(e.clientY-(r.height-H*s)/2)/s}};let mouse=null;
view.addEventListener('pointerdown',e=>{view.setPointerCapture(e.pointerId);down('m',mp(e))});view.addEventListener('pointermove',e=>{mouse=mp(e);move('m',mouse)});for(const e of['pointerup','pointercancel'])view.addEventListener(e,()=>up('m'));
view.addEventListener('wheel',e=>{if(!panelsOn())return;e.preventDefault();dial(S.s-e.deltaY*.0022)},{passive:false});
addEventListener('keydown',e=>{if(mode==='attract'||e.ctrlKey||e.metaKey)return;if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();dial(S.s+(e.key==='ArrowUp'?.05:-.05));return}if(e.repeat)return;if(e.key>='1'&&e.key<='6')act(MENU[e.key-1].id);else if(e.key==='0')jump(0);else if(e.key==='s'||e.key==='S')scan();else if(e.key==='r'||e.key==='R')record()});
function pointers(){hover=null;const see=p=>{const h=hit(p,0);if(h?.k==='btn')hover=h.id};if(mouse&&!document.body.classList.contains('idle'))see(mouse);
 trk.hands.forEach(h=>{const id='h'+h.side;if(!h.cur)return;see(h.cur);if(h.pinch&&!h.was)down(id,h.cur,14*U);else if(h.pinch)move(id,h.cur);else up(id);h.st.was=h.pinch});for(const k of[...grabs.keys()])if(k[0]==='h'&&!trk.hands.some(h=>'h'+h.side===k))up(k)}

/* --------------------------------------------------------------- tracking */
let FL,HL,PL,SG,lastV=-1,fn=0,meas=null;const hst={Left:{},Right:{}},camC=document.createElement('canvas'),cg=camC.getContext('2d',{willReadFrequently:false}),fc=document.createElement('canvas'),fg=fc.getContext('2d',{willReadFrequently:true});fc.width=24;fc.height=10;
async function loadTracking(){const M=await import(CFG.lib+'/vision_bundle.mjs'),fs=await M.FilesetResolver.forVisionTasks(CFG.lib+'/wasm');const mk=async(C,o,m)=>{for(const delegate of['GPU','CPU'])try{return await C.createFromOptions(fs,{...o,runningMode:'VIDEO',baseOptions:{modelAssetPath:CFG.mp+m,delegate}})}catch(e){if(delegate==='CPU')throw e}};
 FL=await mk(M.FaceLandmarker,{numFaces:1},'face_landmarker/face_landmarker/float16/1/face_landmarker.task');HL=await mk(M.HandLandmarker,{numHands:2,minHandDetectionConfidence:.5},'hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task');
 PL=await mk(M.PoseLandmarker,{numPoses:1},'pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task');SG=await mk(M.ImageSegmenter,{outputConfidenceMasks:true,outputCategoryMask:false},'image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite')}
const conv=(l,zk=1)=>l.map(p=>[(1-p.x)*ASP,1-p.y,-p.z*ASP*zk,p.visibility??1]);
function ease(prev,next,min,max,k){if(!prev||prev.length!==next.length)return next;for(let i=0;i<next.length;i++){const a=prev[i],b=next[i],d=Math.hypot(a[0]-b[0],a[1]-b[1]),q=clamp(min+d*k,min,max);for(let j=0;j<3;j++)b[j]=lerp(a[j],b[j],q);b[3]=lerp(a[3],b[3],.4)}return next}
const avg=(f,ids)=>{const o=[0,0,0];for(const i of ids)for(let j=0;j<3;j++)o[j]+=f[i][j]/ids.length;return o};
let shownT=-9;const blink={n:0,c:false};
function readFace(r){const l=r.faceLandmarks?.[0];if(!l){if(T-trk.faceT>.4){trk.face=null;meas=null;if(T-(trk.headT??-9)>.5)trk.head=null}return}
 const f=trk.face=ease(T-trk.faceT<.5?trk.face:null,conv(l),.35,.95,30);trk.faceT=T;const D=(a,b)=>V.l(V.s(f[a],f[b]));
 trk.head=headFrame({r:f[234],l:f[454],top:f[10],chin:f[152],eye:avg(f,[33,133,263,362])});trk.chin=f[152];trk.mouth=avg(f,[13,14]);trk.er=avg(f,[33,133]);trk.el=avg(f,[263,362]);
 const er=clamp(((D(159,145)+D(158,153))/2/D(33,133)-.08)/.22),el=clamp(((D(386,374)+D(385,380))/2/D(263,362)-.08)/.22);if((er+el)/2<.22){if(!blink.c)blink.n++;blink.c=true}else if((er+el)/2>.4)blink.c=false;
 if(T-shownT>.25){shownT=T;const h=trk.head,ir=f.length>477?(D(469,471)+D(474,476))/2:0,ps=trk.pose;meas={er:Math.round(er*20)*5,el:Math.round(el*20)*5,mouth:D(13,14)/D(78,308)*100,yaw:Math.round(Math.asin(clamp(h.ez[0],-1,1))*57.3),roll:Math.round(Math.asin(clamp(h.ex[1],-1,1))*57.3),cm:ir?Math.round(11.7*.714*ASP/ir/10):Math.round(140*.714*ASP/h.wid/10),sh:ps&&T-trk.poseT<.6?Math.round(Math.atan2(ps[12][1]-ps[11][1],ps[12][0]-ps[11][0])*57.3):null}}}
function readPose(r){const l=r.landmarks?.[0];if(!l)return;const p=trk.pose=ease(T-trk.poseT<.6?trk.pose:null,conv(l,.35),.25,.8,14);
 if(T-trk.faceT>.4&&p[7][3]>.5&&p[8][3]>.5&&p[0][3]>.5){const mid=(a,b)=>V.k(V.a(p[a],p[b]),.5),eye=mid(2,5),mo=mid(9,10),dn=[mo[0]-eye[0],mo[1]-eye[1],0],w=V.n(V.s(p[8],p[7]));const chin=V.a(eye,dn,1.75);trk.head=headFrame({r:p[8],l:p[7],top:V.a(eye,dn,-1.4),chin,eye});const q=Math.max(trk.head.wid,trk.head.hgt*1.12);trk.head.wid=q;trk.chin=chin;trk.mouth=mo;trk.el=p[2];trk.er=p[5];trk.headT=T}if(p[11][3]<.4||p[12][3]<.4)return;trk.poseT=T;const ex=V.n(V.s(p[12],p[11]));let up=[0,1,0];if(p[23][3]>.6&&p[24][3]>.6)up=V.n(V.s(V.k(V.a(p[11],p[12]),.5),V.k(V.a(p[23],p[24]),.5)));up=V.n(V.a(up,ex,-V.d(up,ex)));trk.torso={o:V.k(V.a(p[11],p[12]),.5),ex,ey:up,ez:V.n(V.x(ex,up)),wid:V.l(V.s(p[12],p[11]))}}
function readHands(r){const raw=r.landmarks.slice(0,2).map((l,i)=>({p:conv(l),lab:(r.handedness||r.handednesses)?.[i]?.[0]?.categoryName}));const ps=trk.pose&&T-trk.poseT<.6?trk.pose:null;
 for(const h of raw){const x=h.p[0];if(ps&&(ps[15][3]>.4||ps[16][3]>.4)){const a=Math.hypot(x[0]-ps[15][0],x[1]-ps[15][1]),b=Math.hypot(x[0]-ps[16][0],x[1]-ps[16][1]);h.side=a<b?'Left':'Right'}else h.side=x[0]>(trk.head?trk.head.o[0]:ASP/2)?'Right':'Left'}
 if(raw.length===2&&raw[0].side===raw[1].side){raw.sort((a,b)=>a.p[0][0]-b.p[0][0]);raw[0].side='Left';raw[1].side='Right'}
 trk.hands=raw.map(h=>{const s=hst[h.side],fresh=T-(s.t??-9)<.35;const p=ease(fresh?s.p:null,h.p,.45,1,26),D=(a,b)=>V.l(V.s(p[a],p[b])),D2=(a,b)=>Math.hypot(p[a][0]-p[b][0],p[a][1]-p[b][1]),size=Math.max(D(0,9),D(5,17)*1.2);const pd=D2(4,8)/size,pinch=fresh&&s.pinch?pd<.40:pd<.26;const m=px(V.k(V.a(p[4],p[8]),.5));let cur={x:m[0],y:m[1]};if(fresh&&s.cur){const d=Math.hypot(cur.x-s.cur.x,cur.y-s.cur.y)/H,k=clamp(.22+d*16,.22,.9);cur={x:lerp(s.cur.x,cur.x,k),y:lerp(s.cur.y,cur.y,k)}}
  let c=0;[8,12,16,20].forEach((t,i)=>{if(D(0,t)>D(0,[6,10,14,18][i])*1.12&&D(t,[5,9,13,17][i])>size*.52)c++});if(D(4,17)>D(3,17)*1.04&&D(4,5)>size*.45)c++;const was=fresh&&s.was;Object.assign(s,{p,t:T,pinch,cur});return{side:h.side,p3:p,size,pd,pinch,was,cur,count:c,st:s}})}
function readMask(m){const w=m.width,h=m.height,d=m.getAsFloat32Array();const o=readMask.o?.length===w*h?readMask.o:(readMask.o=new Uint8Array(w*h));for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;o[i]=o[i]*.3+d[y*w+w-1-x]*178.5}gl.bindTexture(gl.TEXTURE_2D,tM);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,w,h,0,gl.RED,gl.UNSIGNED_BYTE,o);gl.generateMipmap(gl.TEXTURE_2D)}
function live(now){if(video.readyState<2||video.currentTime===lastV)return null;lastV=video.currentTime;fn++;cg.setTransform(-1,0,0,1,W,0);cg.drawImage(video,0,0,W,H);
 readFace(FL.detectForVideo(video,now));readHands(HL.detectForVideo(video,now));if(fn%2)readPose(PL.detectForVideo(video,now));else SG.segmentForVideo(video,now,r=>readMask(r.confidenceMasks[r.confidenceMasks.length-1]));if(T-trk.poseT>1)trk.torso=null;readPulse();return camC}

/* pulse from skin colour (green-channel photoplethysmography) */
const pulse={buf:[],bpm:0,ok:false,n:0,wave:null,t:0};
function readPulse(){const f=trk.face,B=pulse.buf;if(!f||T-trk.faceT>.1){B.length=0;pulse.n=0;pulse.bpm=0;pulse.ok=false;pulse.wave=null;return}
 const a=px(f[109]),b=px(f[338]),c=px(f[108]),x=Math.min(a[0],b[0]),y=Math.min(a[1],b[1]),w=Math.abs(b[0]-a[0]),h=Math.abs(c[1]-a[1]);if(w<8||h<3)return;fg.drawImage(camC,x,y+h*.15,w,h*.8,0,0,24,10);const d=fg.getImageData(0,0,24,10).data;let r=0,gg=0,bb=0;for(let i=0;i<d.length;i+=4){r+=d[i];gg+=d[i+1];bb+=d[i+2]}B.push([T,gg/(r+gg+bb+1)]);while(B.length&&T-B[0][0]>12)B.shift();pulse.n=T-B[0][0];
 if(T-pulse.t<.5||pulse.n<4)return;pulse.t=T;pulseCalc()}
function pulseCalc(){const B=pulse.buf,fs=20,N=Math.floor(pulse.n*fs),t0=B[0][0];const y=[];for(let i=0,j=0;i<N;i++){const t=t0+i/fs;while(j<B.length-2&&B[j+1][0]<t)j++;const a=B[j],b=B[j+1];y.push(lerp(a[1],b[1],clamp((t-a[0])/((b[0]-a[0])||1))))}
 const w=fs,q=y.map((v,i)=>{let s=0,n=0;for(let k=Math.max(0,i-w/2|0);k<=Math.min(N-1,i+w/2);k++){s+=y[k];n++}return v-s/n});let best=0,bp=0,tot=0,cnt=0;for(let bpm=48;bpm<=150;bpm+=1){const o=bpm/60*Math.PI*2/fs;let c=0,s=0;for(let i=0;i<N;i++){const h=.5-.5*Math.cos(2*Math.PI*i/(N-1));c+=q[i]*h*Math.cos(o*i);s+=q[i]*h*Math.sin(o*i)}const p=c*c+s*s;tot+=p;cnt++;if(p>best){best=p;bp=bpm}}
 const r=best/(tot/cnt+1e-12);pulse.snr=r;pulse.bpm=pulse.bpm?lerp(pulse.bpm,bp,.25):bp;const good=pulse.n>=8&&r>6&&Math.abs(pulse.bpm-bp)<6;pulse.run=good?(pulse.run||0)+1:0;pulse.ok=pulse.run>=3;const z=q.map((v,i)=>{let s=0,n=0;for(let k=Math.max(0,i-2);k<=Math.min(N-1,i+2);k++){s+=q[k];n++}return s/n}).slice(-100),m=Math.max(...z.map(Math.abs),1e-6);pulse.wave=z.map(v=>v/m)}

/* ------------------------------------------------------------- sound, voice */
let AC,out,mic,muted=false;
const sfx={init(){if(AC)return;AC=new(window.AudioContext||webkitAudioContext)();out=AC.createGain();out.gain.value=.5;out.connect(AC.destination);const b=AC.createBuffer(1,AC.sampleRate,AC.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;this.b=b},
 o(f0,f1,l,v,at=0){if(!AC||mode==='attract')return;const s=AC.createOscillator(),a=AC.createGain(),t=AC.currentTime+at;s.frequency.setValueAtTime(f0,t);s.frequency.exponentialRampToValueAtTime(f1,t+l);a.gain.setValueAtTime(.0001,t);a.gain.exponentialRampToValueAtTime(v,t+.006);a.gain.exponentialRampToValueAtTime(.0001,t+l);s.connect(a).connect(out);s.start(t);s.stop(t+l)},
 n(f0,f1,l,v){if(!AC||mode==='attract')return;const s=AC.createBufferSource(),f=AC.createBiquadFilter(),a=AC.createGain(),t=AC.currentTime;s.buffer=this.b;s.loop=true;f.type='bandpass';f.Q.value=3;f.frequency.setValueAtTime(f0,t);f.frequency.exponentialRampToValueAtTime(f1,t+l);a.gain.setValueAtTime(.0001,t);a.gain.exponentialRampToValueAtTime(v,t+l*.2);a.gain.exponentialRampToValueAtTime(.0001,t+l);s.connect(f).connect(a).connect(out);s.start();s.stop(t+l)},
 click(){this.o(1900,1200,.05,.18);this.o(240,120,.07,.2)},tick(){this.o(2600,2200,.025,.08)},sweep(){this.n(400,2600,.9,.16);this.o(70,48,.8,.25)},scan(){this.n(300,1800,2,.12);this.o(62,58,4.4,.22);for(let i=0;i<9;i++)this.o(1500+i*60,1400,.03,.05,.6+i*.22)},done(){this.o(660,660,.14,.12);this.o(990,990,.3,.12,.12)}};
let talking=0;function say(t){if(muted||mode==='attract'||!window.speechSynthesis)return;speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(t);u.rate=1.02;u.pitch=.85;const v=speechSynthesis.getVoices();u.voice=v.find(x=>/Google UK English Female|Microsoft (Sonia|Libby|Aria)/.test(x.name))||v.find(x=>x.lang.startsWith('en'))||null;talking=performance.now()+3000;u.onend=()=>talking=performance.now()+350;speechSynthesis.speak(u)}
const fired=new Map();function hear(text,key){if(performance.now()<talking)return;text=' '+text.toLowerCase().replace(/[^a-z ]/g,' ').replace(/\s+/g,' ')+' ';let b=null;for(const[ws,a]of WORDS)for(const w of ws){const p=text.lastIndexOf(' '+w+' ');if(p>=0&&(!b||p>b.p))b={p,a}}if(!b)return;const f=fired.get(key);if(f!==undefined&&b.p<=f)return;fired.set(key,b.p);if(fired.size>40)fired.delete(fired.keys().next().value);command(b.a)}
function command(a){if(!panelsOn())return;const m=MENU.find(q=>q.id===a);if(a==='scan')scan();else if(a==='surface')jump(0),note('Surface');else if(a==='deeper'||a==='shallower'){const k=S.s+(a==='deeper'?1:-1)*(S.s>=4&&!(a==='shallower'&&S.s<4.2)?.2:1);S.s<4&&k<=4?jump(clamp(Math.round(k),0,4)===4?4.4:clamp(Math.round(k),0,4)):dial(k)}else if(m&&!isOn(m))act(a)}
function startVoice(){const C=window.SpeechRecognition||window.webkitSpeechRecognition;if(!C)return;const r=new C();r.continuous=r.interimResults=true;r.lang='en-US';let n=0,on=true;r.onresult=e=>{for(let i=e.resultIndex;i<e.results.length;i++)hear(e.results[i][0].transcript,n+':'+i)};r.onerror=e=>{if(e.error==='network'||e.error.includes('not-allowed')){on=false;note(navigator.brave?'Voice is off. Brave blocks it, use Chrome or Edge':'Voice is unavailable. Hands still work')}};r.onend=()=>{n++;if(on)setTimeout(()=>{try{r.start()}catch{}},250)};try{r.start()}catch{}}
let MR;function record(){if(MR){MR.stop();return}sfx.init();if(!window.MediaRecorder){note('This browser cannot record');return}const st=view.captureStream(30),mx=AC.createMediaStreamDestination();out.connect(mx);let ms;if(mic){ms=AC.createMediaStreamSource(mic);ms.connect(mx)}mx.stream.getAudioTracks().forEach(t=>st.addTrack(t));const type=['video/mp4;codecs=avc1.42E01F,mp4a.40.2','video/webm;codecs=vp9,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t)),ch=[];MR=new MediaRecorder(st,{mimeType:type,videoBitsPerSecond:14e6});MR.ondataavailable=e=>e.data.size&&ch.push(e.data);MR.onstop=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(ch,{type}));a.download='sixfold.'+(type.includes('mp4')?'mp4':'webm');a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2e4);out.disconnect(mx);ms?.disconnect();MR=null;$('rec').textContent='Record (R)';$('rec').setAttribute('aria-pressed',false)};MR.start(500);$('rec').textContent='Stop and save (R)';$('rec').setAttribute('aria-pressed',true)}

/* --------------------------------------------------------------------- ui */
let idT;const wake=()=>{document.body.classList.remove('idle');clearTimeout(idT);idT=setTimeout(()=>mode==='live'&&document.body.classList.add('idle'),4000)};for(const e of['pointermove','keydown','pointerdown','focusin'])addEventListener(e,wake);
function enter(m){mode=m;$('intro').hidden=true;$('bar').hidden=false;document.body.classList.remove('attract');S.s=S.goal=S.from=S.to=0;S.sweep=2;S.sweeping=false;wake()}
$('rescan').onclick=e=>{e.target.blur();scan()};$('rec').onclick=e=>{e.target.blur();record()};$('snd').onclick=e=>{e.target.blur();muted=!muted;sfx.init();out.gain.value=muted?0:.5;if(muted)window.speechSynthesis?.cancel();e.target.textContent=muted?'Sound off':'Sound on'};
$('demo').onclick=async()=>{sfx.init();AC.resume();$('demo').disabled=true;try{await ready;enter('demo');scan()}catch{}$('demo').disabled=false};
$('start').onclick=async()=>{const b=$('start');b.disabled=true;$('err').hidden=true;try{sfx.init();AC.resume();if(!navigator.mediaDevices)throw Object.assign(new Error(),{name:'Insecure'});$('status').textContent='Waiting for camera permission';const vc={width:{ideal:1280},height:{ideal:720},facingMode:'user'};let st;try{st=await navigator.mediaDevices.getUserMedia({video:vc,audio:{echoCancellation:true}})}catch{st=await navigator.mediaDevices.getUserMedia({video:vc})}
  $('status').textContent='Loading body tracking and scan data, about 30 MB the first time';if(st.getAudioTracks().length)mic=new MediaStream(st.getAudioTracks());video.srcObject=new MediaStream(st.getVideoTracks());await video.play();await Promise.all([ready,loadTracking()]);resize(video.videoWidth,video.videoHeight);camC.width=W;camC.height=H;trk.head=trk.torso=null;enter('live');scan();startVoice()}
 catch(e){console.error(e);video.srcObject?.getTracks().forEach(t=>t.stop());mic?.getTracks().forEach(t=>t.stop());mic=null;$('err').hidden=false;$('err').textContent=e.name==='NotAllowedError'?'The camera is blocked. Click the camera icon in the address bar, allow access, then try again.':e.name==='NotFoundError'?'No camera found. Plug one in, or explore without a camera.':e.name==='NotReadableError'?'Another app is using the camera. Close it, then try again.':e.name==='Insecure'?'The camera only works on https or localhost.':'Something did not load. Check your connection, then try again.'}
 $('status').textContent='';b.disabled=false};

/* ------------------------------------------------------------------- loop */
function specimen(){const a=mode==='attract',y=a?Math.sin(T*.35)*.75:Math.sin(T*.3)*.38,p=Math.sin(T*.23)*.05,cx=a&&innerWidth>760?ASP*.70:ASP*.5,k=.00215;const ex=[Math.cos(y),0,-Math.sin(y)],ez0=[Math.sin(y),0,Math.cos(y)],ey=V.n([ez0[0]*p,1,ez0[2]*p]),ez=V.n(V.x(ex,ey));const o=[cx+ez[0]*.12,.63,ez[2]*.12];trk.head={o,ex,ey,ez,wid:146*k,hgt:112*k};const y2=y*.55,x2=[Math.cos(y2),0,-Math.sin(y2)],z2=[Math.sin(y2),0,Math.cos(y2)],w=290*k;trk.torso={o:[cx,.63-186*k,0],ex:x2,ey:[0,1,0],ez:z2,wid:w};trk.hands=[]}
let last=performance.now(),manual=false,ema=16,lowT=0;
function tick(dt,now){T+=dt;let src=null;if(mode==='live')src=live(now);else specimen();
 if(mode==='attract'){const c=[0,1,2,3,4.42],q=T/3.4,i=Math.floor(q)%5,n=(i+1)%5,f=ss(.72,1,q%1);S.s=S.from=S.to=c[n]===0?lerp(c[i],0,f):lerp(c[i],c[n],f);if(!S.ready)S.s=S.from=S.to=0}
 if(S.scan>=0){const b=S.scan;if(!(mode==='live'&&!trk.head&&b<.4))S.scan+=dt;if(b<4.4&&S.scan>=4.4){sfx.done();note('Scan complete');say(mode==='live'&&meas?`Scan complete. Body map locked. You are about ${meas.cm} centimetres away.`:'Scan complete.')}if(S.scan>SCAN)S.scan=-1}
 if(S.sweeping){S.sweep-=dt*1.25;if(S.sweep<-.05){S.sweeping=false;S.sweep=2;S.from=S.to}}
 if(mode!=='attract')pointers();render(src)}
function loop(now){requestAnimationFrame(loop);if(manual)return;const raw=now-last;last=now;ema=lerp(ema,Math.min(raw,120),.04);tick(clamp(raw/1000,.001,.05),now);if(mode==='live'&&ema>38&&CFG.vol>.5){lowT+=raw;if(lowT>4000){CFG.vol=.5;resize(W,H);lowT=0}}else lowT=0}
resize(1280,720);loadMsg();requestAnimationFrame(loop);
window.__sx={S,CFG,trk,R,menu,rail,vit,pulse,act,jump,dial,scan,hear,down,move,up,btn,resize,loadTracking,ready,set manual(v){manual=v},get mode(){return mode},get meas(){return meas},get T(){return T},pulseCalc,step(n=1,dt=1/30){for(let i=0;i<n;i++)tick(dt,performance.now())}};
