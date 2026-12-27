/** GLSL for the pal: a glassy two-tone jelly, its face, and the tinted light it leaves on the floor. */
export const VERT = `#version 300 es
precision highp float; layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in float open_;
uniform mat4 view, model; uniform vec3 wob; uniform vec4 poke; uniform vec3 pokeDir; uniform float spin;
out vec3 at, nor, still; out float open;
vec3 soft(vec3 q){ // A finger sinks in and the skin around it swells; then the whole body sways.
  float d=length(q-poke.xyz)/.4; q+=pokeDir*poke.w*(exp(-d*d*2.6)-.22*exp(-(d-1.25)*(d-1.25)*7.));
  float k=1.+wob.x*(.35+q.z*.45), w=1./sqrt(max(k,.3)); q=vec3(q.x*w,q.y*w,q.z*k); q.xy+=wob.yz*q.z*q.z*.45;
  float c=cos(spin), s=sin(spin); return vec3(c*q.x-s*q.y,s*q.x+c*q.y,q.z); }
void main(){ vec3 q=(model*vec4(p,1.)).xyz, m=normalize(mat3(model)*n), a=normalize(cross(m,abs(m.z)<.9?vec3(0,0,1):vec3(1,0,0))), b=cross(m,a);
  vec3 o=soft(q), u=soft(q+a*.02)-o, v=soft(q+b*.02)-o; at=o; nor=normalize(cross(u,v)); if(dot(nor,m)<0.&&abs(spin)<.01) nor=-nor; still=q; open=open_; gl_Position=view*vec4(o,1.); }`;
const LIGHT = `
uniform vec3 eye;
float pane(vec3 r, vec3 d, vec2 half_, float edge){ vec3 s=normalize(cross(vec3(0,0,1),d)), t=cross(d,s); float f=dot(r,d); if(f<=0.) return 0.;
  vec2 q=vec2(dot(r,s),dot(r,t))/f; q=abs(q)-half_+.06; float k=length(max(q,0.))+min(max(q.x,q.y),0.)-.06; return smoothstep(edge,-edge,k); }
vec3 done(vec3 c){ c=mix(c,1.-exp(-(c-.8)*1.4)*.2,step(.8,c)); return pow(clamp(c,0.,1.),vec3(1./2.2)); }`;
export const BODY = `#version 300 es
precision highp float; in vec3 at, nor, still; in float open; out vec4 o; uniform vec3 top, low, blushA, blushB; uniform float blushR, dark, mid; ${LIGHT}
void main(){ vec3 n=normalize(nor), v=normalize(eye-at), r=reflect(-v,n), key=normalize(vec3(-.5,-.55,.75));
  float face=max(dot(n,v),0.), rim=pow(1.-face,2.6);
  vec3 inward=refract(-v,n,.76), heart=vec3(0.,.05,mid);      // Look into the jelly: the view bends at the skin.
  vec3 to=heart-at; float along=max(dot(to,inward),0.), miss=length(to-inward*along);
  float depth=smoothstep(0.,1.,face), glow=exp(-miss*miss*5.5)*depth;
  float h=mix(still.z,at.z+inward.z*.9,.45), g=smoothstep(1.5,.05,h);
  vec3 base=mix(top,low,g), deep=pow(base,vec3(1.7))*.98;
  vec3 c=mix(pow(base,vec3(1.18))*1.05,deep,smoothstep(.95,.3,face)*(.5+.4*smoothstep(.2,-.6,n.z)));      // Thicker towards the turn, darker below.
  c=mix(c,mix(pow(low,vec3(.85))*1.12,vec3(1.),.4),glow*.75);                    // A soft light lives inside.
  float pool=pow(max(dot(inward,-key),0.),3.);                // Light gathers on the side away from the lamp.
  c+=mix(low,vec3(1.),.35)*pool*.34*depth;
  c=mix(c,base*.3+.72,clamp(rim*1.05,0.,.86));                // Clear bright edge, like thick glass.
  c*=mix(vec3(1.),pow(base,vec3(.5))*.8,(1.-open)*.8);
  float b=min(length(still-blushA),length(still-blushB)); c=mix(c,c*vec3(1.05,.6,.66)+vec3(.13,0.,.015),smoothstep(blushR,0.,b)*.42);
  float shine=pane(r,normalize(vec3(-.52,-.5,.7)),vec2(.19,.13),.025), low_=pane(r,normalize(vec3(.62,-.45,-.12)),vec2(.07,.42),.1);
  c+=(shine*.85+low_*.32)*smoothstep(0.,.5,open)+pane(r,normalize(vec3(-.52,-.5,.7)),vec2(.34,.24),.4)*.12;
  float a=clamp(mix(.97,mix(.88,.96,dark),depth)+glow*.12+shine*.2+rim*.2,0.,1.);
  o=vec4(done(c)*a,a); }`;
export const PART = `#version 300 es
precision highp float; in vec3 at, nor, still; in float open; out vec4 o; uniform vec3 colour; uniform float flat_; ${LIGHT}
void main(){ if(flat_>.5){ o=vec4(pow(colour,vec3(1./2.2)),1.); return; } vec3 n=normalize(nor), v=normalize(eye-at), r=reflect(-v,n);
  o=vec4(done(colour*(1.+max(0.,-n.z)*2.)+pow(1.-max(dot(n,v),0.),3.)*.12+pane(r,normalize(vec3(-.4,-.7,.5)),vec2(.4,.25),.3)*.05),1.); }`;
export const FLOOR_VERT = `#version 300 es
precision highp float; uniform mat4 view; out vec2 uv; void main(){ vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; uv=q*.5+.5; gl_Position=view*vec4(q*2.6,0.,1.); }`;
export const FLOOR = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D map; uniform vec3 low; uniform float dark;
void main(){ float near=texture(map,uv).r, far=texture(map,uv-vec2(.03,.01)).g, a=clamp(near*.34+far*.34,0.,.6)*smoothstep(.53,.34,length(uv*2.-1.));
  vec3 tint=pow(low,vec3(1./2.2)), c=mix(tint*.6,tint*.18,dark); float lit=smoothstep(.34,.0,length((uv-vec2(.53,.5))*vec2(1.,1.5)*2.))*.42*(1.-near); o=vec4(c*a+tint*lit*(1.-a),a+lit*(1.-a)); }`;
