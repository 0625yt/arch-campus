/** GLSL for the pal: fluffy down drawn in shells, smooth toys and face parts, and the shade on the floor. */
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
/** Feathers are thin shells of the body, each a little further out, kept only where a strand is. */
export const FUR_VERT = VERT.replace(
  "uniform float spin;",
  "uniform float spin, len; uniform int shells; uniform vec3 bareA, bareB, beak; out vec3 root; out float h;",
).replace(
  "vec3 o=soft(q)",
  `float away=min(min(length(q-bareA),length(q-bareB))*1.05,length(q-beak)*.8);
  root=p; h=float(gl_InstanceID)/float(shells);
  float tuft=.8+.35*sin(p.x*9.+sin(p.z*7.)*1.7)*sin(p.z*8.+p.y*6.+1.); // Clumps of longer and shorter down.
  float l=len*tuft*smoothstep(.07,.2,away)*smoothstep(-.02,.16,p.z)*(.45+.55*open_);
  q+=m*l*h+(vec3(0.,0.,-1.)+vec3(sin(p.z*5.+p.y*4.),0.,cos(p.x*6.))*.5)*l*h*h*.55; vec3 o=soft(q)`,
);
export const FUR = `#version 300 es
precision highp float; precision highp sampler3D; in vec3 at, nor, still, root; in float open, h; out vec4 o;
uniform vec3 coat, blushA, blushB; uniform float blushR; uniform sampler3D strands; ${LIGHT}
void main(){ vec2 k=texture(strands,root*4.3).rg; float a=1.;
  if(h>0.){ a=smoothstep(h*.92,h*.92+.16,k.r+.1*(1.-h)); if(a<.06) discard; a*=1.-h*h*.35; }
  vec3 n=normalize(nor), v=normalize(eye-at), key=normalize(vec3(-.5,-.6,.72)); float face=max(dot(n,v),0.);
  float lit=smoothstep(-.75,.9,dot(n,key)), sky=n.z*.5+.5;
  vec3 deep=pow(coat,vec3(2.3))*vec3(.9,.76,.7), c=mix(deep,coat,clamp(lit*.74+sky*.3,0.,1.));
  c*=mix(.84,1.12,h)*mix(.93,1.05,k.g)*mix(vec3(.86,.72,.66),vec3(1.),smoothstep(0.,.75,open));      // Shade between strands and in the creases.
  vec2 d=vec2(length((still-blushA)*vec3(.8,1.,1.25)),length((still-blushB)*vec3(.8,1.,1.25)));
  c=mix(c,vec3(1.,.36,.4),smoothstep(blushR,blushR*.35,min(d.x,d.y))*.5);
  c+=pow(1.-face,2.5)*(.1+.22*h)*(.4+.6*lit)*coat;                          // Light caught in the outer down.
  o=vec4(pow(clamp(c*1.03,0.,1.),vec3(1./2.2))*a,a); }`;
export const PART = `#version 300 es
precision highp float; in vec3 at, nor, still; in float open; out vec4 o; uniform vec3 colour; uniform float flat_; ${LIGHT}
void main(){ if(flat_>.5){ o=vec4(pow(colour,vec3(1./2.2)),1.); return; }
  vec3 n=normalize(nor), v=normalize(eye-at), r=reflect(-v,n), key=normalize(vec3(-.5,-.6,.72)); float face=max(dot(n,v),0.);
  float lit=smoothstep(-.6,.95,dot(n,key));
  vec3 c=mix(pow(colour,vec3(1.35))*.5,colour*1.04,lit)+colour*max(0.,-n.z)*.12;
  c+=pow(1.-face,3.5)*.28*(.4+.6*(n.z*.5+.5))+pane(r,normalize(vec3(-.45,-.55,.72)),vec2(.2,.13),.06)*.62+pane(r,normalize(vec3(-.45,-.55,.72)),vec2(.6,.42),.5)*.1;
  o=vec4(done(c),1.); }`;
export const FLOOR_VERT = `#version 300 es
precision highp float; uniform mat4 view; out vec2 uv; void main(){ vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; uv=q*.5+.5; gl_Position=view*vec4(q*2.6,0.,1.); }`;
export const FLOOR = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D map; uniform vec3 low;
void main(){ float near=texture(map,uv).r, far=texture(map,uv-vec2(.03,.01)).g, a=clamp(near*.34+far*.34,0.,.6)*smoothstep(.53,.34,length(uv*2.-1.));
  o=vec4(pow(low,vec3(1./2.2))*.42*a,a); }`;
