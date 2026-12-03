import * as T from 'three';

export { vertex, corona };
const vertex = `varying vec2 st; varying vec3 n; varying vec3 eye; void main(){st=uv;vec4 p=modelViewMatrix*vec4(position,1.);eye=normalize(-p.xyz);n=normalize(normalMatrix*normal);gl_Position=projectionMatrix*p;}`;
function corona(radius: number) {
  return new T.Mesh(
    new T.SphereGeometry(radius, 72, 48),
    new T.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: `varying vec2 st;varying vec3 n;varying vec3 eye;void main(){float rim=pow(1.-abs(dot(normalize(n),normalize(eye))),2.6);float rays=.8+.2*sin(st.x*120.+6.*sin(st.y*27.));gl_FragColor=vec4(1.,.38,.09,rim*rays*.8);}`,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
}
