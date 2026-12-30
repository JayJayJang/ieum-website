// All GLSL lives here. Directions are unit vectors; "view" space is x right, y up, z forward.
// The dome is a stereographic projection: shapes stay true and the horizon stays a circle.

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
#define PI 3.14159265359
uniform vec4 uCam;   // center x, center y, pixels per unit, pixel ratio (device pixels, y up)
uniform vec2 uRes;
`;
const POINTING = `
uniform mat3 uView;  // horizontal to view
uniform vec3 uUp;    // zenith in view space
uniform mat3 uFrom;  // the vertex's own frame to horizontal
vec3 lift(vec3 v){   // refraction: air raises things near the horizon
  float s=clamp(dot(v,uUp),-1.,1.); if(s<-.07||s>.98) return v;
  float h=degrees(asin(s)), g=max(h,-1.);
  float r=radians(1.02/tan(radians(g+10.3/(g+5.11)))/60.)*(h<-1.?(h+4.)/3.:1.);
  vec3 t=normalize(uUp-s*v); return v*cos(r)+t*sin(r);
}
vec3 see(vec3 d){ return lift(uView*(uFrom*d)); }
vec2 onScreen(vec3 v){ return uCam.xy+v.xy*(2./(1.+v.z))*uCam.z; }
vec4 clip(vec2 p){ return vec4(p/uRes*2.-1.,0.,1.); }
`;
const RAY = `
uniform mat3 uBack;  // view to horizontal
vec3 looking(out float perPx){ // direction under this pixel, and radians per pixel
  vec2 q=(gl_FragCoord.xy-uCam.xy)/uCam.z; float r=dot(q,q); perPx=4./(4.+r)/uCam.z;
  return uBack*(vec3(4.*q,4.-r)/(4.+r));
}
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
`;
const FULL = HEAD + `void main(){ gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.); }`;

export const sky = [FULL, HEAD + RAY + `
uniform mat3 uToEq; uniform sampler3D uAir; uniform sampler2D uMilky; uniform vec3 uGrid;
uniform vec3 uSun, uMoon; uniform vec4 uLight; // Sun step, Sun level, Moon step, Moon level
uniform vec4 uMix;                             // Milky Way, street light, Moon glare, Sun glare
uniform float uDim;                            // a telescope spreads the sky's glow thinner
out vec4 o;
vec3 air(float stepAt,float a,float c){
  vec2 s=vec2(sqrt(a),pow(acos(clamp(c,-1.,1.))/PI,.625)); s=(s*(uGrid.xy-1.)+.5)/uGrid.xy;
  return texture(uAir,vec3(s,stepAt)).rgb;
}
void main(){
  float px; vec3 d=looking(px); float z=d.z, alt=asin(clamp(z,-1.,1.)), a=max(alt,0.)/(PI*.5), deg=max(degrees(alt),0.);
  vec2 hd=normalize(d.xy+vec2(1e-6,0.)); vec3 c=vec3(0.);
  if(uLight.y>0.) c+=air(uLight.x,a,dot(hd,normalize(uSun.xy+1e-6)))*uLight.y;
  if(uLight.w>0.) c+=air(uLight.z,a,dot(hd,normalize(uMoon.xy+1e-6)))*uLight.w;
  float low=exp(-deg/12.);
  c+=mix(vec3(.0018,.0040,.0108),vec3(.0072,.0150,.0315),low);
  c+=uMix.y*(vec3(.072,.054,.043)*low+vec3(.017,.0165,.0195));
  if(uMix.x>0.){
    vec3 e=uToEq*d; vec2 uv=vec2(.25-atan(e.y,e.x)/(2.*PI),.5-asin(clamp(e.z,-1.,1.))/PI);
    float lod=log2(max(1.,px*2048./(2.*PI)))+.35; vec3 m=textureLod(uMilky,uv,lod).rgb;
    m=mix(vec3(dot(m,vec3(.3,.5,.2)))*vec3(1.02,.99,1.),m,.55); m=pow(max(m-.012,0.),vec3(1.6));   // calmer color, and a gentler fall-off than the photograph
    float thick=1./(max(z,0.)+.025*exp(-11.*max(z,0.)));
    c+=m*vec3(.95,.92,.90)*uMix.x*exp(-.20*(min(thick,14.)-1.));
  }
  float am=degrees(distance(d,uMoon)), as=degrees(distance(d,uSun));
  c*=uDim; c+=uMix.z*vec3(.74,.87,1.)*(.16*exp(-am/.8)+.045*exp(-am/4.)+.012*exp(-am/16.));
  c+=uMix.w*vec3(1.,.86,.68)*(1.6*exp(-as/1.1)+.30*exp(-as/5.)+.06*exp(-as/20.));
  c=pow(1.-exp(-c),vec3(1./2.2)); c+=(hash(gl_FragCoord.xy)-.5)/200.;
  o=vec4(c,1.);
}`];

export const land = [FULL, HEAD + RAY + `
uniform sampler2D uLand; uniform vec4 uShape; // town amount, window light, opacity, haze
uniform vec3 uNear, uFar, uHaze;
out vec4 o;
void main(){
  float px; vec3 d=looking(px); if(d.z>.17) discard;
  float alt=degrees(asin(clamp(d.z,-1.,1.))), az=atan(-d.y,d.x)/(2.*PI), p=degrees(px);
  float e=max(p,.045)/360.; vec4 h=texture(uLand,vec2(az,.5)), s=(texture(uLand,vec2(az+e,.5))-texture(uLand,vec2(az-e,.5)))/(e*720.);
  vec4 cover=clamp((h-alt)/(p*sqrt(1.+s*s))+.5,0.,1.);
  float trees=max(cover.y,clamp((h.y+(h.z-h.y)*(1.-uShape.x)-alt)/(p*sqrt(1.+s.z*s.z))+.5,0.,1.));
  float town=clamp((h.w*uShape.x-alt)/p+.5,0.,1.)*step(.001,uShape.x);
  vec3 ground=mix(uNear,uFar,1.-exp(-max(-alt,0.)/16.));
  vec3 c=mix(uHaze,uNear,.62); float k=cover.x;
  c=mix(c,ground,trees); k=max(k,trees);
  if(town>0.){
    vec3 b=mix(uHaze,uNear,.80); vec2 g=vec2(az*360.*2.6,alt*2.1), cell=floor(g), f=fract(g);
    float w=step(.2,f.x)*step(f.x,.8)*step(.25,f.y)*step(f.y,.8), on=step(hash(cell),.34)*step(.35,alt)*step(alt,h.w*uShape.x-.25);
    b+=vec3(1.,.72,.42)*mix(w*on,on*.36,smoothstep(.08,.3,p))*uShape.y*(.35+.65*hash(cell+7.));
    c=mix(c,b,town*(1.-trees)); k=max(k,town);
  }
  c+=(hash(gl_FragCoord.xy)-.5)/200.; k*=uShape.z; o=vec4(c*k,k);
}`];

export const stars = [HEAD + POINTING + `
layout(location=0) in vec4 aStar; layout(location=1) in vec4 aTint; // direction + magnitude, color + seed
uniform vec4 uSee;   // faintest magnitude, size, twinkle, seconds
uniform vec3 uAir2;  // extinction in magnitudes per air mass, hide below horizon, stand out against city light
uniform vec3 uDisc;  // the Moon's disc, which hides what is behind it
flat out vec3 vTint; flat out vec3 vR; // core radius, sprite radius, strength
void main(){
  vec3 v=see(aStar.xyz); float s=dot(v,uUp); gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=1.; vTint=aTint.rgb; vR=vec3(0.);
  if(v.z<-.93||(uAir2.y>.5&&s<-.012)) return;
  float thick=1./(max(s,0.)+.025*exp(-11.*max(s,0.))), m=aStar.w+uAir2.x*(min(thick,13.)-1.), x=uSee.x-m; if(x<=0.) return; x+=uAir2.z*1.6*smoothstep(0.,.35,x);
  vec2 p=onScreen(v); if(distance(p,uDisc.xy)<uDisc.z) return; float r=min(.60*pow(10.,.104*x),7.5)*uSee.y, a=smoothstep(0.,1.5,x)*(.55+.45*min(1.,x/3.2));
  float low=exp(-max(s,0.)*7.), k=uSee.z*(.07+.34*low)*step(.001,aTint.a), q=aTint.a*97.;
  float w=sin(uSee.w*(5.+3.*fract(q))+q)*sin(uSee.w*(3.1+2.*fract(q*1.7))+q*2.3);
  a*=1.+k*w; r*=1.+.35*k*w;
  vTint*=mix(vec3(1.),vec3(1.,.86,.68),clamp((thick-2.)/14.,0.,1.)*uAir2.x*4.);
  if(x>4.5) vTint+=k*.5*vec3(sin(uSee.w*9.+q),sin(uSee.w*11.+q*2.),sin(uSee.w*10.+q*3.));
  float R=(x>3.?r*(2.2+min(x-3.,3.)*.95):r+1.)+1.; gl_PointSize=2.*R*uCam.w; if(p.x<-R*4.||p.y<-R*4.||p.x>uRes.x+R*4.||p.y>uRes.y+R*4.) return;
  gl_Position=clip(p); vR=vec3(r*uCam.w,R*uCam.w,a);
}`, HEAD + `
flat in vec3 vTint; flat in vec3 vR; out vec4 o;
void main(){
  float d=length(gl_PointCoord-.5)*2.*vR.y; float core=1.-smoothstep(vR.x-.55,vR.x+.75,d);
  float halo=vR.y>vR.x*1.9?exp(-d*d/(vR.x*vR.x*2.6))*.55+.20*exp(-d/(vR.x*1.15)):0.; halo*=1.-smoothstep(vR.y*.72,vR.y,d);
  vec3 c=mix(vTint,vec3(1.),.62*core)*core+vTint*halo*(1.-core); o=vec4(c*vR.z,0.);
}`];

export const lines = [HEAD + POINTING + `
layout(location=0) in vec2 aCorner; layout(location=1) in vec3 aA; layout(location=2) in vec3 aB; layout(location=3) in vec3 aSpan; // from, to, group
uniform vec4 uGroup[112]; // strength, highlight, how much is drawn
uniform vec2 uThick; uniform float uHide;
out float vSide; out float vA; flat out float vHalf; flat out float vHi;
void main(){
  vec4 g=uGroup[int(aSpan.z)]; gl_Position=vec4(2.,2.,2.,1.); vSide=vA=vHalf=vHi=0.;
  if(g.x+g.y<.004||aSpan.x>=g.z) return;
  vec3 a=see(aA), b=see(aB); if(min(a.z,b.z)<-.90) return;
  if(aSpan.y>g.z) b=normalize(mix(a,b,(g.z-aSpan.x)/(aSpan.y-aSpan.x)));
  vec2 p=onScreen(a), q=onScreen(b), d=q-p; float l=max(length(d),1e-3); d/=l;
  vHi=g.y; vHalf=mix(uThick.x,uThick.y,g.y)*.5*uCam.w; float w=vHalf+1.; vSide=aCorner.y*w;
  float s=dot(aCorner.x<.5?a:b,uUp); vA=max(g.x,g.y)*(uHide>.5?smoothstep(-.012,.03,s):1.);
  gl_Position=clip(mix(p,q,aCorner.x)+vec2(-d.y,d.x)*vSide);
}`, HEAD + `
uniform vec4 uTint, uTintHi; in float vSide; in float vA; flat in float vHalf; flat in float vHi; out vec4 o;
void main(){ vec4 t=mix(uTint,uTintHi,vHi); float k=clamp(vHalf+.5-abs(vSide),0.,1.)*vA*t.a; o=vec4(t.rgb*k,k*.35); }`];

export const pictures = [HEAD + POINTING + `
layout(location=0) in vec2 aAt; // 0 to 1 across the picture, from the top left
uniform mat3 uFit; uniform vec3 uCorner[4]; uniform float uFlat; out vec2 vAt; out float vS;
void main(){
  vec3 d=uFlat>.5?normalize(mix(mix(uCorner[0],uCorner[1],aAt.x),mix(uCorner[3],uCorner[2],aAt.x),aAt.y)):normalize(uFit*vec3(aAt,1.));
  vec3 v=see(d); vAt=aAt; vS=dot(v,uUp); gl_Position=v.z<-.88?vec4(2.,2.,2.,1.):clip(onScreen(v));
}`, HEAD + `
uniform sampler2D uPic; uniform vec4 uInk; uniform float uHide; in vec2 vAt; in float vS; out vec4 o;
void main(){
  vec3 c=texture(uPic,vAt).rgb; vec2 q=abs(vAt-.5)*2.; q*=q; float e=1.-smoothstep(.60,1.,sqrt(sqrt(dot(q,q)))); c=max(c-.012,0.);
  o=vec4(c*uInk.rgb*uInk.a*e*(uHide>.5?smoothstep(-.01,.05,vS):1.),0.);
}`];

export const globe = [HEAD + `
uniform vec4 uAt; out vec2 vP; // center, radius in pixels, half width in radii
void main(){ vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; vP=c*(uAt.w+2./uAt.z); gl_Position=vec4((uAt.xy+vP*uAt.z)/uRes*2.-1.,0.,1.); }`, HEAD + `
uniform vec4 uAt; uniform mat3 uBody; uniform vec3 uSunward; uniform sampler2D uSkin, uRings;
uniform vec4 uLook;    // polar squash, surface kind (0 rock, 1 cloud, 2 Sun), has rings, exposure
uniform vec4 uShadow;  // Earth's shadow on the Moon: center x, y, umbra radius, on
uniform float uSolid;  // 0 lets the sky's own glow show in front of the dark side
in vec2 vP; out vec4 o;
vec4 ring(float r){ float u=(r-1.2363)/1.0931; return u<0.||u>1.?vec4(0.):texture(uRings,vec2(u,.5)); }
void main(){
  vec3 S=vec3(1.,1.,1./uLook.x), p=uBody*vec3(vP,0.), f=uBody*vec3(0.,0.,1.), L=uBody*uSunward;
  vec3 a=p*S, d=f*S; float dd=dot(d,d), b=dot(a,d), miss=sqrt(max(dot(a,a)-b*b/dd,0.)), cover=clamp((1.-miss)*uAt.z+.5,0.,1.);
  vec3 c=vec3(0.); float t=1e9;
  if(cover>0.){
    t=(-b-sqrt(max(b*b-dd*(dot(a,a)-1.),0.)))/dd; vec3 h=normalize(a+t*d), n=normalize(h*S);
    vec2 uv=vec2(.5+atan(h.y,h.x)/(2.*PI),.5-asin(clamp(h.z,-1.,1.))/PI);
    float seam=fwidth(uv.x)>.5?1.:0.; vec3 skin=seam>.5?textureLod(uSkin,uv,0.).rgb:texture(uSkin,uv).rgb; skin*=skin;
    float s=dot(n,L), v=max(-dot(n,normalize(f)),0.);
    if(uLook.y>1.5){ c=vec3(1.,.95,.86)*(1.-.45*(1.-v))*2.2; }
    else {
      float day=uLook.y<.5?max(s,0.)/(max(s,0.)+v+.02)*2.*smoothstep(-.02,.08,s):pow(max(s,0.),.85)*mix(.62,1.,pow(v,.45));
      if(uLook.z>.5&&abs(L.z)>1e-3){ vec3 at=p+t*f; float u=-at.z/L.z; if(u>0.) day*=1.-.75*ring(length((at+u*L).xy)).a; }
      c=skin*day*uLook.w; c+=skin*vec3(.55,.72,1.)*(uLook.y<.5?.012:0.)*uLook.w;
      if(uShadow.w>.5){ float q=distance(vP,uShadow.xy)-uShadow.z; float um=1.-smoothstep(-.10,.05,q), pe=1.-smoothstep(0.,1.95,q); c*=mix(vec3(1.),vec3(.42),pe*(1.-um)); c=mix(c,c*vec3(.30,.075,.035),um); }
    }
  }
  float k=cover;
  if(uLook.z>.5&&abs(f.z)>1e-4){
    float u=-p.z/f.z; vec3 at=p+u*f; vec4 r=ring(length(at.xy));
    if(r.a>0.&&(cover<.5||u<t)){
      float s=dot(at,L), dark=s<0.?1.-smoothstep(.96,1.02,length(at-s*L)):0.; float lit=sign(L.z)==sign(-f.z)?1.:.32;
      vec3 rc=r.rgb*r.rgb*.95*lit*(1.-dark)*uLook.w; c=mix(c,rc,r.a); k=max(k,r.a);
    }
  }
  c=pow(1.-exp(-c*1.6),vec3(1./2.2)); o=vec4(c*k,k*uSolid);
}`];
