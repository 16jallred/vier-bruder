/* VIER BRÜDER — faces, hair, beards and headgear.
   The four heads are built offline from the title picture (see soldiers/CREDITS-heads.txt): one skin mesh
   with the eyes in it, one mesh of hair strands, one mesh of gear, and a light version of all of it for
   soldiers further away. This file holds the parts of the shaders that make skin look like skin and hair
   look like hair, and swaps in the light version by distance. */
(() => {
'use strict';
const T = window.THREE;
const API = { far: 7 };                            // metres at which the light version takes over
window.VB_HEADS = API;
if (!T) return;

/* attribute `_skin` (x: how much light goes through, y: wet and glossy like an eye) */
const VARY = 'attribute vec4 _skin;\nvarying vec4 vSkin;\n';
const SKIN_LIGHT = `
varying vec4 vSkin;
void RE_Direct_Skin( const in IncidentLight directLight, const in GeometricContext geometry, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	float nl = dot( geometry.normal, directLight.direction );
	vec3 w = vec3( 0.42, 0.16, 0.09 ) * vSkin.x;                       // red light bleeds round into the shadow side
	vec3 dif = clamp( ( nl + w ) / ( ( 1.0 + w ) * ( 1.0 + w * 0.35 ) ), 0.0, 1.0 );
	vec3 li = directLight.color;
	#ifndef PHYSICALLY_CORRECT_LIGHTS
		li *= PI;
	#endif
	reflectedLight.directSpecular += saturate( nl ) * li * BRDF_Specular_GGX( directLight, geometry.viewDir, geometry.normal, material.specularColor, material.specularRoughness );
	reflectedLight.directDiffuse += dif * li * BRDF_Diffuse_Lambert( material.diffuseColor );
}
#undef RE_Direct
#define RE_Direct RE_Direct_Skin
`;
const HAIR_LIGHT = `
varying vec3 vStrand;
void RE_Direct_Hair( const in IncidentLight directLight, const in GeometricContext geometry, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	vec3 t = normalize( vStrand ), l = directLight.direction, v = geometry.viewDir;
	float nl = dot( geometry.normal, l );
	float dif = clamp( nl * 0.62 + 0.38, 0.0, 1.0 ); dif *= dif * 0.55 + 0.45;
	vec3 li = directLight.color;
	#ifndef PHYSICALLY_CORRECT_LIGHTS
		li *= PI;
	#endif
	// light glides along a strand: one white shine near the root side, one in the colour of the hair
	vec3 h = normalize( l + v ); float n = 0.12;
	float t1 = dot( normalize( t + geometry.normal * n ), h ), t2 = dot( normalize( t - geometry.normal * n * 1.6 ), h );
	float s1 = pow( sqrt( max( 0.0, 1.0 - t1 * t1 ) ), 90.0 ), s2 = pow( sqrt( max( 0.0, 1.0 - t2 * t2 ) ), 18.0 );
	float lit = smoothstep( -0.25, 0.35, nl );
	reflectedLight.directSpecular += lit * li * ( vec3( 0.020 ) * s1 + material.diffuseColor * 0.17 * s2 );
	reflectedLight.directDiffuse += dif * li * BRDF_Diffuse_Lambert( material.diffuseColor );
}
#undef RE_Direct
#define RE_Direct RE_Direct_Hair
`;
const HAIR_ALPHA = `
	diffuseColor.a = clamp( diffuseColor.a * 1.35 - 0.06, 0.0, 1.0 );
	if ( diffuseColor.a < HAIRCUT ) discard;
`;
API.patch = (m, kind, core) => {
  if (kind === 'skin') {
    m.onBeforeCompile = s => {
      s.vertexShader = VARY + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvSkin = _skin;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + SKIN_LIGHT)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n\tnormal = normalize( mix( normal, geometryNormal, vSkin.y ) );')
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
	{ float lum = dot( diffuseColor.rgb, vec3( 0.33 ) ) / max( 0.001, dot( diffuse, vec3( 0.33 ) ) );
	  roughnessFactor = mix( mix( 0.72, roughnessFactor, smoothstep( 0.18, 0.5, lum ) ), 0.16, vSkin.y ); }`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
	{ vec3 vd = normalize( vViewPosition ), up = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
	  float nv = saturate( dot( normal, vd ) );
	  reflectedLight.indirectDiffuse *= 1.0 + 0.55 * vSkin.x * pow( 1.0 - nv, 3.0 );           // fine down on the skin catches light at the edge
	  float sky = smoothstep( 0.15, 0.75, dot( reflect( -vd, normal ), up ) );
	  reflectedLight.indirectSpecular += vSkin.y * vec3( 0.86, 0.93, 1.0 ) * ( 0.02 + 0.22 * sky * ( 0.12 + pow( 1.0 - nv, 3.0 ) ) ); }`);
    };
    m.customProgramCacheKey = () => 'vb-skin';
  } else if (kind === 'hair') {
    // two passes: the solid middle of every strand first, then its soft edges (stored from the inside out) blended over it
    m.vertexColors = true; m.side = T.DoubleSide; m.transparent = !core; m.depthWrite = !!core; if (core) m.alphaTest = 0.5;
    m.onBeforeCompile = s => {
      s.vertexShader = 'attribute vec4 _skin;\nvarying vec3 vStrand;\n' + s.vertexShader.replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>
	vec3 strandT = _skin.xyz * 2.0 - 1.0;
	#ifdef USE_SKINNING
		strandT = ( skinMatrix * vec4( strandT, 0.0 ) ).xyz;
	#endif
	vStrand = normalMatrix * strandT;`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + HAIR_LIGHT)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
	{ vec3 vd = normalize( vViewPosition ); normal = normalize( normal + vd * max( 0.0, 0.45 - dot( normal, vd ) ) ); }      // no glare on strips seen edge-on`)
        .replace('#include <alphatest_fragment>', HAIR_ALPHA.replace('HAIRCUT', core ? '0.62' : '0.04'))
        // strands are lit as part of the whole head of hair, not as flat cards: the back of a card uses the same normal
        .replace('#include <normal_fragment_begin>', T.ShaderChunk.normal_fragment_begin.replace(/#ifdef DOUBLE_SIDED[\s\S]*?#endif/, ''));
    };
    m.customProgramCacheKey = () => 'vb-hair' + (core ? 1 : 0);
  }
  else if (kind === 'gear') {            // cloth, plastic and metal in one material: `_skin` = roughness, metal, reflections
    m.vertexColors = true;
    m.onBeforeCompile = s => {
      s.vertexShader = VARY + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvSkin = _skin;');
      s.fragmentShader = 'varying vec4 vSkin;\n' + s.fragmentShader
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSkin.x;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSkin.y;')
        .replace('#include <lights_fragment_maps>', `vec3 irr0 = irradiance;
#include <lights_fragment_maps>
	irradiance = mix( irr0, irradiance, vSkin.z );
	#if defined( RE_IndirectSpecular )
		radiance *= vSkin.z;
	#endif`);
    };
    m.customProgramCacheKey = () => 'vb-gear';
  }
  return m;
};
/* a scope brings far soldiers close, so the switch counts how large the head is on the screen, not just how far away it is */
class HeadLOD extends T.LOD {
  update(cam) {
    if (this.levels.length < 2) return;
    const a = cam.matrixWorld.elements, b = this.matrixWorld.elements, d = Math.hypot(a[12] - b[12], a[13] - b[13], a[14] - b[14]) * (cam.isPerspectiveCamera ? Math.tan(cam.fov * Math.PI / 360) / 0.7 : 1) / (cam.zoom || 1);
    const near = d < API.far + (this.levels[0].object.visible ? 0.4 : 0);          // a little slack, so it does not flicker back and forth
    this.levels[0].object.visible = near; this.levels[1].object.visible = !near;
  }
}
/* near and far version of a head: nodes `head_hi` and `head_lo` of a soldier file */
API.lod = scene => {
  const hi = scene.getObjectByName('head_hi'), lo = scene.getObjectByName('head_lo');
  if (!hi || !lo) return;
  const hair = [];
  scene.traverse(o => { if (o.isMesh && /_hair$/.test(o.material.name) && !o.userData.core) hair.push(o); });
  hair.forEach(o => {
    const m = o.material.clone(); m.name = o.material.name + 'core'; API.patch(m, 'hair', true);
    const c = o.clone(); c.material = m; c.userData.core = true; o.parent.add(c); o.renderOrder = 1;
    if (window.VB_CHARS) VB_CHARS.materials.push({ m, gun: false });
  });
  const p = hi.parent, l = new HeadLOD(); l.name = 'head'; p.remove(hi); p.remove(lo);
  l.addLevel(hi, 0); l.addLevel(lo, API.far); p.add(l);
};
})();
