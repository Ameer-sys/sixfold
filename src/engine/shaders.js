export const VS = `#version 300 es
out vec2 uv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,0,1);}`
const HEAD = `#version 300 es
precision highp float;in vec2 uv;uniform float uT,uAsp;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
`
const NOISE = `
float h(uint n){n=(n<<13U)^n;n=n*(n*n*15731U+789221U)+1376312589U;return float(n&0x7fffffffU)/2147483647.;}
vec3 h3(int i){uint n=uint(i)*3U;return vec3(h(n),h(n+1U),h(n+2U));}
vec3 flow(vec3 p,float t){return vec3(sin(p.y*5.1+t)+cos(p.z*4.3-t*.7),sin(p.z*4.7+t*.8)+cos(p.x*5.3+t*.6),sin(p.x*4.1-t*.9)+cos(p.y*3.9+t))*.5;}
`
// Bone particles. Each one follows one or two joints, so necks and shoulders bend instead of splitting.
export const VS_PT = `#version 300 es
precision highp float;precision highp int;
layout(location=0) in vec3 p;layout(location=1) in vec2 wv;layout(location=2) in vec3 n;layout(location=3) in uvec2 ab;
uniform vec4 uM[144];uniform float uVis[48];uniform float uAsp,uT,uSize,uForm,uFar,uCut,uSweep,uDir,uBand,uBias;uniform vec2 uUnit;uniform int uBrain;
out float vA,vV,vHot;out vec3 vN;${NOISE}
vec3 X(int k,vec3 q){return vec3(dot(uM[k*3],vec4(q,1.)),dot(uM[k*3+1],vec4(q,1.)),dot(uM[k*3+2],vec4(q,1.)));}
vec3 Rr(int k,vec3 q){return vec3(dot(uM[k*3].xyz,q),dot(uM[k*3+1].xyz,q),dot(uM[k*3+2].xyz,q));}
void main(){int a=int(ab.x),b=int(ab.y);bool limb=a>=6;vec3 q=p*(limb?uUnit.y:uUnit.x);vec3 w=mix(X(a,q),X(b,q),wv.x);vN=normalize(mix(Rr(a,n),Rr(b,n),wv.x)+1e-6);
 vV=wv.y;vA=min(uVis[a],uVis[b])*(uBrain==1?1.:a>=10&&a<42?.42:a==5?1.7:a>=42?1.5:a==1?.86:1.);vHot=0.;vec3 r=h3(gl_VertexID);
 float f=smoothstep(0.,1.,uForm*1.6-r.x*.6);vec3 c=w+flow(w*2.+r,uT*.8)*.42+(r-.5)*vec3(.9,.7,.4);w=mix(c,w,f);vA*=.12+.88*f;
 w+=flow(w*9.+r.x*6.,uT*1.3)*.00055;
 float s=(w.y-uSweep)*uDir;float e=exp(-s*s*900.)*uBand;w+=(r-.5)*vec3(.05,.03,.05)*e+flow(w*14.,uT*4.)*.010*e;vHot=e;vA*=mix(1.,smoothstep(.0,.012,s),step(.5,uBand));
 if(uBrain==1&&q.z>uCut){vA=0.;}
 if(uBrain==1){float d=(uCut-q.z);vHot=max(vHot,exp(-d*d*.05)*step(uCut,95.));}
 gl_Position=vec4(w.x/uAsp*2.-1.,w.y*2.-1.,clamp(-w.z*.6-uBias,-.999,.999),1.);gl_PointSize=uSize;if(vA<.01)gl_Position=vec4(9.,9.,9.,1.);}`
export const FS_X = `#version 300 es
precision highp float;in float vA,vV,vHot;in vec3 vN;out vec4 o;uniform float uE;void main(){vec2 d=gl_PointCoord-.5;float g=exp(-dot(d,d)*5.);o=vec4(vA*uE*g,vA*uE*g*vHot,0.,0.);}`
export const FS_Z = `#version 300 es
precision highp float;in float vA;out vec4 o;void main(){vec2 d=gl_PointCoord-.5;if(vA<.35||dot(d,d)>.25)discard;o=vec4(0);}`
export const FS_L = `#version 300 es
precision highp float;precision highp int;in float vA,vV,vHot;in vec3 vN;out vec4 o;uniform float uE;uniform int uBrain;
void main(){vec2 d=gl_PointCoord-.5;float g=exp(-dot(d,d)*5.);vec3 n=normalize(vN);if(n.z<0.)n.z*=-.35;
 float k=max(dot(n,normalize(vec3(-.55,.62,.56))),0.),f=max(dot(n,normalize(vec3(.8,.1,.35))),0.),r=pow(1.-clamp(n.z,0.,1.),2.4),s=pow(max(dot(n,normalize(vec3(-.3,.35,.9))),0.),26.);
 vec3 c=vec3(.70,.80,.88)*k*1.1+vec3(.16,.30,.42)*f*.55+vec3(.30,.55,.75)*r*.75+vec3(.035,.055,.075)+vec3(.9,.97,1.)*s*.35;
 if(uBrain==1){float gm=smoothstep(.55,.82,vV);c*=mix(vec3(.38,.50,.62),vec3(1.05,1.02,1.),gm);}
 c+=vec3(.55,.85,1.)*vHot*1.1;o=vec4(c*vA*uE*g,uE*g*vA);}`
// The person, rebuilt as particles from the live picture
export const VS_H = `#version 300 es
precision highp float;precision highp int;uniform sampler2D uV,uK;uniform ivec2 uG;uniform float uAsp,uT,uSize,uForm,uSweep,uDir,uBand;out float vA;out vec3 vC;${NOISE}
float kk(vec2 p,float l){return textureLod(uK,p,l).r;}
void main(){ivec2 g=ivec2(gl_VertexID%uG.x,gl_VertexID/uG.x);vec3 r=h3(gl_VertexID);vec2 t=(vec2(g)+.5+(r.xy-.5)*.42)/vec2(uG);float m=smoothstep(.35,.7,kk(t,0.));
 vec2 e=vec2(1.6/float(uG.x),1.6/float(uG.y));vec3 c0=textureLod(uV,t,0.).rgb;float l=dot(c0,vec3(.3,.59,.11));float lx=dot(textureLod(uV,t+vec2(e.x,0),0.).rgb-textureLod(uV,t-vec2(e.x,0),0.).rgb,vec3(.33)),ly=dot(textureLod(uV,t+vec2(0,e.y),0.).rgb-textureLod(uV,t-vec2(0,e.y),0.).rgb,vec3(.33));
 float av=dot(textureLod(uV,t,5.).rgb,vec3(.3,.59,.11));l=clamp(l*.62+(l-av)*1.25+.06,0.,1.);float ed=clamp(length(vec2(lx,ly))*4.,0.,1.);float th=(kk(t,2.)+kk(t,3.)+kk(t,4.)+kk(t,5.))*.25;float rim=pow(clamp(1.-kk(t,2.8),0.,1.),1.2);
 vec3 w=vec3(t.x*uAsp,t.y,th*.3);float fr=.5+.5*sin(t.y*330.-uT*1.5);w.xy+=flow(vec3(w.xy*7.,r.z*3.),uT*.9).xy*(.0012+.006*rim);
 float f=smoothstep(0.,1.,uForm*1.6-r.x*.6);w=mix(w+flow(w*2.+r,uT*.8)*.4+(r-.5)*.8,w,f);
 float esc=step(.965,r.z)*rim;float life=fract(uT*(.12+.2*r.y)+r.x);w.y+=esc*life*.16;w.xy+=esc*flow(vec3(w.xy*4.,r.x),uT).xy*.05*life;
 float s=(w.y-uSweep)*uDir;float q=exp(-s*s*900.)*uBand;w.xy+=(r.xy-.5)*.05*q;
 vC=mix(vec3(.20,.34,.46),vec3(.80,.90,.97),clamp(l*1.35+ed*.6,0.,1.))*(.05+pow(l,1.5)*1.5+ed*.55+rim*.55)*(.72+.28*fr)+vec3(.5,.85,1.)*q;
 vA=m*(.15+.85*f)*mix(1.,1.-life,esc)*mix(1.,smoothstep(0.,.012,s),step(.5,uBand));if(vA<.02)w.x=99.;gl_Position=vec4(w.x/uAsp*2.-1.,w.y*2.-1.,0.,1.);gl_PointSize=uSize*(.88+.24*r.y);}`
export const FS_H = `#version 300 es
precision highp float;in float vA;in vec3 vC;out vec4 o;uniform float uE;void main(){vec2 d=gl_PointCoord-.5;o=vec4(vC*vA*uE*exp(-dot(d,d)*6.),0.);}`
export const VS_D = `#version 300 es
precision highp float;precision highp int;uniform float uT,uAsp,uSize;out float vA;${NOISE}
void main(){vec3 r=h3(gl_VertexID+77);vec3 w=vec3(fract(r.x+uT*.004*(r.z-.5))*uAsp,fract(r.y+uT*(.004+.012*r.z)),r.z);w.xy+=flow(w*3.,uT*.25).xy*.03;vA=(.25+.75*r.z)*(.5+.5*sin(uT*(.6+r.x)+r.y*40.));gl_Position=vec4(w.x/uAsp*2.-1.,w.y*2.-1.,0.,1.);gl_PointSize=uSize*(.6+1.5*r.z*r.z);}`
export const FS_D = `#version 300 es
precision highp float;in float vA;out vec4 o;uniform float uE;void main(){vec2 d=gl_PointCoord-.5;o=vec4(vec3(.45,.62,.75)*vA*uE*exp(-dot(d,d)*9.),0.);}`
export const FS_MAIN = HEAD + `
out vec4 o;uniform sampler2D uV,uK,uX,uL,uB,uBl,uH,uD;uniform float uLive,uD0,uD1,uSweep,uLine,uLineOn,uPulse;
float mb(vec2 p,float l){vec2 d=exp2(l)/vec2(textureSize(uK,0))*.6;return (textureLod(uK,p,l).r*2.+textureLod(uK,p+d,l).r+textureLod(uK,p-d,l).r+textureLod(uK,p+d*vec2(1,-1),l).r+textureLod(uK,p+d*vec2(-1,1),l).r)/6.;}
vec3 C,E,Hg;float M,X,Xh,So,Lu;
vec3 film(float a){float f=1.-exp(-a);vec3 c=mix(vec3(.07,.16,.25),vec3(.36,.52,.64),smoothstep(.0,.55,f));c=mix(c,vec3(.93,.98,1.),smoothstep(.45,1.,f));return c*pow(f,1.05)*1.15;}
vec3 layer(int i){
 if(i==0)return uLive>.5?C+Hg*.10:film(X*.55)*.5;
 if(i==1)return uLive>.5?E+Hg*1.05:film(X*.55)*.6;
 if(i==2)return mix(E*.7,vec3(.004,.008,.012),M)+film(X+So*.34+M*So*pow(Lu,.8)*.40)+Hg*.035+vec3(.5,.85,1.)*Xh*.5;
 if(i==3){vec4 l=texture(uL,uv);float k=clamp(l.a*1.15,0.,1.);return (mix(E*.8,vec3(.004,.007,.010),M)+Hg*.14)*(1.-k*.9)+l.rgb/max(l.a,.02)*k*k*(3.-2.*k)*.92+vec3(.5,.85,1.)*Xh*.25;}
 vec4 b=i==4?texture(uB,uv):texture(uBl,uv);return mix(E*.6,vec3(.003,.006,.009),M)+film(X*.42)*.20*(1.-clamp(b.a,0.,.9))+Hg*.045+b.rgb/max(b.a,.02)*smoothstep(.02,.9,b.a)*1.02;}
vec3 at(float d){int i=int(floor(d));float f=fract(d);f=f*f*(3.-2.*f);if(i>=5)return layer(5);if(f<.004)return layer(i);return mix(layer(i),layer(i+1),f);}
void main(){vec3 v=pow(texture(uV,uv).rgb,vec3(2.2));Lu=dot(v,vec3(.25,.65,.1));M=uLive>.5?smoothstep(.3,.7,textureLod(uK,uv,0.).r):0.;
 float e2=clamp(1.-mb(uv,2.4),0.,1.);C=mix(vec3(Lu),v,.62)*vec3(.88,.99,1.10)*mix(.62,1.,M)+vec3(.25,.55,.78)*M*pow(e2,1.6)*.5;
 E=vec3(.42,.60,.74)*Lu/(1.+6.*Lu)*.10+vec3(.0025,.0045,.0065);
 vec4 x=texture(uX,uv);X=x.r;Xh=x.g;So=M*(.25+.75*smoothstep(.35,1.,(mb(uv,4.)+mb(uv,5.))*.5));Hg=texture(uH,uv).rgb;
 float w=smoothstep(uSweep-.004,uSweep+.004,uv.y);vec3 c=uD0==uD1?at(uD1):mix(at(uD0),at(uD1),w);
 if(uLineOn>.01){float l=uv.y-uLine,b=smoothstep(.12,.07,abs(l));if(uD1<.5)c=mix(c,layer(2)*1.2,b*uLineOn*max(M,1.-uLive));c+=vec3(.45,.78,1.)*(exp(-abs(l)*700.)*.9+exp(-abs(l)*34.)*.06)*uLineOn*(.2+.8*max(M,smoothstep(.0,.1,X)));}
 if(uD0!=uD1){float q=abs(uv.y-uSweep);c+=vec3(.45,.78,1.)*(exp(-q*700.)*.7+exp(-q*40.)*.05)*(.15+.85*max(M,smoothstep(.0,.1,X)));}
 c+=texture(uD,uv).rgb;c*=1.+uPulse*.10*max(M,smoothstep(0.,.1,X));o=vec4(c,1.);}`
export const FS_BLUR = HEAD + `out vec4 o;uniform sampler2D uX;uniform vec2 uD;void main(){vec3 s=vec3(0);float w=0.;for(int i=-4;i<=4;i++){float g=exp(-float(i*i)/7.);s+=min(texture(uX,uv+uD*float(i)).rgb,vec3(5.))*g;w+=g;}o=vec4(s/w,1.);}`
export const FS_OUT = HEAD + `out vec4 o;uniform sampler2D uX,uB1,uB2,uH;uniform vec4 uP[3];uniform float uRad;
float rr(vec2 p,vec4 r){vec2 c=r.xy+r.zw*.5,q=abs(p-c)-r.zw*.5+uRad;return length(max(q,0.))+min(max(q.x,q.y),0.)-uRad;}
void main(){vec2 k=(uv-.5);vec2 ca=k*dot(k,k)*.0035;vec3 c=vec3(texture(uX,uv+ca).r,texture(uX,uv).g,texture(uX,uv-ca).b);c+=max(texture(uB1,uv).rgb-.35,0.)*.34+texture(uB2,uv).rgb*.10;vec2 p=vec2(uv.x*uAsp,uv.y);
 for(int i=0;i<3;i++){if(uP[i].z<=0.)continue;float d=rr(p,uP[i]);float in1=smoothstep(.0012,-.0012,d);if(in1>0.){float y=(p.y-uP[i].y)/uP[i].w;vec3 g=texture(uB2,uv).rgb*.42+mix(vec3(.004,.008,.012),vec3(.014,.026,.036),y);c=mix(c,g,in1*.88);}
  float y=clamp((p.y-uP[i].y)/uP[i].w,0.,1.);c+=vec3(.30,.44,.55)*smoothstep(.0014,.0,abs(d+.0007))*(.12+.65*y*y);}
 c=c*(1.+c*.12)/(1.+c*.42);c=pow(clamp(c,0.,1.),vec3(1./2.2));c*=1.-dot(k,k)*.5;c+=(h1(uv*911.+fract(uT*.7))-.5)*.02;vec4 h=texture(uH,uv);c=c*(1.-h.a)+h.rgb;o=vec4(c,1.);}`
