/** GLSL for the pal: a soft matte lump in three colours with its eyes printed on, and the tinted shade under it. */
export const VERT = `#version 300 es
precision highp float; layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in float open_;
uniform mat4 view, model; uniform vec3 wob; uniform vec4 poke; uniform vec3 pokeDir; 
out vec3 at, nor, still; out float open;
vec3 soft(vec3 q){ // A finger sinks in and the skin around it swells; then the whole body sways.
  float d=length(q-poke.xyz)/.4; q+=pokeDir*poke.w*(exp(-d*d*2.6)-.22*exp(-(d-1.25)*(d-1.25)*7.));
  float k=1.+wob.x*(.35+q.z*.45), w=1./sqrt(max(k,.3)); q=vec3(q.x*w,q.y*w,q.z*k); q.xy+=wob.yz*q.z*q.z*.45; return q; }
void main(){ vec3 q=(model*vec4(p,1.)).xyz, m=normalize(mat3(model)*n), a=normalize(cross(m,abs(m.z)<.9?vec3(0,0,1):vec3(1,0,0))), b=cross(m,a);
  vec3 o=soft(q), u=soft(q+a*.02)-o, v=soft(q+b*.02)-o; at=o; nor=normalize(cross(u,v)); if(dot(nor,m)<0.) nor=-nor; still=q; open=open_; gl_Position=view*vec4(o,1.); }`;
export const BODY = `#version 300 es
precision highp float; in vec3 at, nor, still; in float open; out vec4 o; uniform vec3 eye, top, waist, low;
uniform sampler2D eyes; uniform float faceRow, eyeSize, lid, tall; uniform vec3 seatO[2], seatX[2], seatZ[2];
vec3 hue(float t){ return t<.5?mix(top,waist,smoothstep(0.,1.,t*2.)):mix(waist,low,smoothstep(0.,1.,t*2.-1.)); }
void main(){ vec3 n=normalize(nor), v=normalize(eye-at), key=normalize(vec3(-.62,-.62,.62));
  float face=max(dot(n,v),0.), edge=1.-face, lit=dot(n,key);
  // The colour runs down the body and a little to the right, away from the lamp.
  vec3 base=hue(clamp((.86*tall-still.z+still.x*.2)/(.71*tall),0.,1.)), deep=pow(low,vec3(1.6))*vec3(.86,.82,.89);
  vec3 c=mix(base,vec3(1.),smoothstep(.5,1.,lit)*.3);                       // Milky where the lamp falls.
  c=mix(c,vec3(1.),pow(max(dot(n,normalize(key+v)),0.),18.)*.46);             // One wide, soft sheen: velvet, not glass.
  float under=smoothstep(.36,-.55,lit); c=mix(c,mix(pow(base,vec3(1.5))*.86,deep,smoothstep(.54*tall,.21*tall,still.z)),under);
  c=mix(c,pow(base,vec3(1.6))*.88,smoothstep(.55,1.,edge)*.45);                // Skin turning away is richer, never grey.
  c=mix(c,pow(mix(base,low,.4),vec3(1.7))*.86,(1.-smoothstep(.1,1.,open)));   // Soft colour gathers in the folds.
  for(int i=0;i<2;i++){ vec3 d=still-seatO[i]; vec2 q=vec2(dot(d,seatX[i]),-dot(d,seatZ[i]))/eyeSize; q.y/=lid; q.x*=.8+.2*lid;
    if(max(abs(q.x),abs(q.y))<1.58&&d.y<.35){ vec2 cell=vec2(float(i)*.5,faceRow/9.), k=vec2(6.4,28.8), uv=(q+1.6)/k+cell;
      float rest=textureLod(eyes,(clamp(q-vec2(.1,.22),-1.5,1.5)+1.6)/k+cell,4.6).a;   // The eye rests in the skin: a soft hollow around it.
      c=mix(c,pow(c,vec3(1.7))*.9,rest*.55); vec4 e=texture(eyes,uv); c=mix(c,e.rgb/max(e.a,.001),e.a); } }
  c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.99,78.23)))*43758.5)-.5)*.008;    // Hides banding in the long gradients.
  o=vec4(clamp(c,0.,1.),1.); }`;
export const FLOOR_VERT = `#version 300 es
precision highp float; uniform mat4 view; out vec2 uv; void main(){ vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; uv=q*.5+.5; gl_Position=view*vec4(q*2.6,0.,1.); }`;
export const FLOOR = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D map; uniform vec3 low; uniform float dark;
void main(){ float near=texture(map,uv).r, far=texture(map,uv-vec2(.03,.01)).g, a=clamp(near*.34+far*.34,0.,.6)*smoothstep(.53,.34,length(uv*2.-1.));
  vec3 c=mix(mix(low,vec3(.55,.5,.8),.35)*.8,low*.12,dark); o=vec4(c*a,a)*.62; }`;
