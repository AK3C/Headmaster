/* LE COCKPIT : ce qu'on voit de sa propre moto. Accroche a la CAMERA, donc il ne
   bouge jamais a l'ecran — c'est le monde qui penche autour de lui.
   Geometrie simple, mais materiaux justes : c'est le metal qui reflete le ciel et le
   plexiglas qui l'accroche qui font croire au reste. */
import * as THREE from 'three';

/** Le cadran, peint dans un canvas et remis a jour a chaque tour d'aiguille. */
function cadran() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const x = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;

  const dessine = (kmh, tours, ordre) => {
    const R = 256;
    x.clearRect(0, 0, 512, 512);
    const f = x.createRadialGradient(R, R * .8, 20, R, R, R);
    f.addColorStop(0, '#2b323b'); f.addColorStop(1, '#0c0f14');
    x.fillStyle = f; x.beginPath(); x.arc(R, R, R - 6, 0, 7); x.fill();
    x.strokeStyle = '#161b22'; x.lineWidth = 12; x.stroke();

    x.strokeStyle = '#e6edf3'; x.lineCap = 'round';
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * (0.76 + i * 0.148);
      x.lineWidth = i % 2 ? 4 : 8;
      const r1 = R * (i % 2 ? .76 : .70), r2 = R * .88;
      x.beginPath();
      x.moveTo(R + Math.cos(a) * r1, R + Math.sin(a) * r1);
      x.lineTo(R + Math.cos(a) * r2, R + Math.sin(a) * r2);
      x.stroke();
    }
    x.strokeStyle = '#e03b30'; x.lineWidth = 16;
    x.beginPath(); x.arc(R, R, R * .80, Math.PI * 1.94, Math.PI * 2.20); x.stroke();

    const a = Math.PI * (0.76 + Math.max(0, Math.min(1, tours)) * 1.48);
    x.strokeStyle = '#ff6a2b'; x.lineWidth = 13;
    x.beginPath();
    x.moveTo(R - Math.cos(a) * 26, R - Math.sin(a) * 26);
    x.lineTo(R + Math.cos(a) * R * .74, R + Math.sin(a) * R * .74);
    x.stroke();
    x.fillStyle = '#ff6a2b'; x.beginPath(); x.arc(R, R, 17, 0, 7); x.fill();

    x.fillStyle = '#f2f5f8'; x.textAlign = 'center';
    x.font = '700 104px "DejaVu Sans", Arial';
    x.fillText(Math.round(kmh), R, R + 128);
    x.font = '600 34px "DejaVu Sans", Arial';
    x.fillStyle = '#8b97a8'; x.fillText('km/h', R, R + 168);
    if (ordre) {
      x.fillStyle = ordre.couleur;
      x.font = '700 64px "DejaVu Sans", Arial';
      x.fillText(ordre.texte, R, R - 84);
    }
    tex.needsUpdate = true;
  };
  dessine(0, 0, null);
  return { tex, dessine };
}

export function construireCockpit(camera) {
  const g = new THREE.Group();

  const noir = new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: .42, metalness: .75, envMapIntensity: 1 });
  const alu = new THREE.MeshStandardMaterial({ color: 0xb9c2cb, roughness: .22, metalness: .95, envMapIntensity: 1.2 });
  const caoutchouc = new THREE.MeshStandardMaterial({ color: 0x0e1014, roughness: .95, metalness: 0 });

  /* --- GUIDON CLUBMAN : une courbe qui part du centre, s'ecarte et REVIENT vers le
     pilote — c'est ce retour qui fait le clubman, et il se voit d'ici. */
  for (const k of [-1, 1]) {
    const courbe = new THREE.CatmullRomCurve3([
      new THREE.Vector3(k * .02, -0.30, -0.62),
      new THREE.Vector3(k * .16, -0.31, -0.63),
      new THREE.Vector3(k * .25, -0.33, -0.60),
      new THREE.Vector3(k * .295, -0.345, -0.51),
      new THREE.Vector3(k * .30, -0.355, -0.42),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(courbe, 24, .0125, 10, false), noir));
    // poignee et embout
    const poi = new THREE.Mesh(new THREE.CylinderGeometry(.019, .019, .11, 14), caoutchouc);
    poi.position.set(k * .299, -0.352, -0.455);
    poi.rotation.set(Math.PI / 2 - .12, 0, k * .1);
    g.add(poi);
    const emb = new THREE.Mesh(new THREE.CylinderGeometry(.021, .021, .02, 14), alu);
    emb.position.set(k * .301, -0.357, -0.405);
    emb.rotation.copy(poi.rotation);
    g.add(emb);

    // levier
    const lev = new THREE.Mesh(new THREE.BoxGeometry(.082, .006, .013), alu);
    lev.position.set(k * .255, -0.337, -0.487);
    lev.rotation.set(0, k * .35, k * .08);
    g.add(lev);

    /* --- RETRO BOUT-DE-GUIDON. Ce qu'on voit d'un retro depuis la selle, c'est sa
       FACE, pas son dos : le boitier est donc tourne vers le pilote, legerement
       ouvert vers l'exterieur. Le miroir est purement metallique — sans carte
       d'environnement il serait noir, avec elle il rend le ciel. */
    const retro = new THREE.Group();
    retro.position.set(k * .318, -0.250, -0.405);
    retro.rotation.set(-0.16, k * 0.52, 0);
    const tige = new THREE.Mesh(new THREE.CylinderGeometry(.006, .006, .105, 8), noir);
    tige.position.set(0, -.052, .004);
    tige.rotation.set(0, 0, -k * .18);
    retro.add(tige);
    const boitier = new THREE.Mesh(new THREE.CylinderGeometry(.036, .034, .014, 24), noir);
    boitier.rotation.x = Math.PI / 2;
    retro.add(boitier);
    const miroir = new THREE.Mesh(new THREE.CircleGeometry(.032, 24),
      new THREE.MeshStandardMaterial({ color: 0xe6eef6, roughness: .03, metalness: 1, envMapIntensity: 1.7 }));
    miroir.position.z = .0085;
    retro.add(miroir);
    g.add(retro);
  }

  /* --- TE DE FOURCHE ET COMPTEUR : le compteur est POSE sur la moto, pas colle sur
     l'ecran. C'est toute la difference entre un HUD et un tableau de bord. */
  const te = new THREE.Mesh(new THREE.BoxGeometry(.235, .028, .085), noir);
  te.position.set(0, -0.352, -0.585);
  te.rotation.x = .18;
  g.add(te);

  const cad = cadran();
  const boite = new THREE.Mesh(new THREE.CylinderGeometry(.062, .058, .05, 28), noir);
  boite.position.set(0, -0.255, -0.60);
  boite.rotation.set(Math.PI / 2 - .38, 0, 0);
  g.add(boite);
  // le cadran s'eclaire lui-meme : un tableau de bord reste lisible a l'ombre, et il
  // ne doit pas dependre de l'orientation du soleil
  const face = new THREE.Mesh(new THREE.CircleGeometry(.056, 32),
    new THREE.MeshStandardMaterial({
      map: cad.tex, emissiveMap: cad.tex, emissive: 0xffffff, emissiveIntensity: .85,
      roughness: .35, metalness: 0, side: THREE.DoubleSide,
    }));
  face.position.set(0, -0.242, -0.566);
  face.rotation.set(-.38, 0, 0);
  g.add(face);

  /* --- LA BULLE : un plan courbe, presque transparent, tres lisse. Ce qu'on voit
     d'elle, ce sont ses REFLETS — donc c'est l'environnement qui la dessine. */
  const bg = new THREE.PlaneGeometry(.46, .30, 24, 12);
  const pos = bg.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    pos.setZ(i, -(x * x) * 1.15 - (y * y) * .35);   // galbe : creuse au centre, ouverte aux bords
  }
  bg.computeVertexNormals();
  const bulle = new THREE.Mesh(bg, new THREE.MeshPhysicalMaterial({
    color: 0xdce8f2, transparent: true, opacity: .16, roughness: .02, metalness: 0,
    clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 2.2, side: THREE.DoubleSide,
    depthWrite: false,
  }));
  bulle.position.set(0, -0.135, -0.66);
  bulle.rotation.x = .30;
  g.add(bulle);

  /* --- LE RESERVOIR. Sur une Speed 400 en clubman on en voit le haut, juste sous le
     compteur : c'est lui qui dit qu'on est ASSIS sur quelque chose. Sans lui la
     camera flotte, et tout le cockpit a l'air colle sur la vitre. */
  const res = new THREE.Mesh(new THREE.SphereGeometry(.5, 28, 20),
    new THREE.MeshStandardMaterial({ color: 0x8e1f26, roughness: .28, metalness: .35, envMapIntensity: 1.1 }));
  res.scale.set(.32, .15, .46);
  res.position.set(0, -0.47, -0.36);
  g.add(res);
  const bouchon = new THREE.Mesh(new THREE.CylinderGeometry(.033, .033, .012, 20), alu);
  bouchon.position.set(0, -0.398, -0.47);
  bouchon.rotation.x = .1;
  g.add(bouchon);

  /* --- LES MAINS. Deux masses sombres sur les poignees : sans elles, le guidon
     tourne tout seul. */
  for (const k of [-1, 1]) {
    const main = new THREE.Mesh(new THREE.SphereGeometry(.040, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0x23272e, roughness: .82, metalness: .05 }));
    main.position.set(k * .292, -0.356, -0.452);
    main.scale.set(1, .74, 1.3);
    main.rotation.y = k * .2;
    g.add(main);
  }

  /* Le cockpit est recule et remonte d'un bloc : c'est le reglage qu'on refait dix
     fois — la position de chaque piece est relative a la moto, pas a l'ecran. */
  g.position.set(0, 0.018, 0.045);
  g.scale.setScalar(0.94);
  camera.add(g);
  return {
    groupe: g,
    majCadran: cad.dessine,
    /** La bulle et les retros ne doivent pas etre coupes par le plan proche. */
    reglerCamera(cam) { cam.near = 0.12; cam.updateProjectionMatrix(); },
  };
}
