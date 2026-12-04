import {
  ACESFilmicToneMapping, Color, DirectionalLight, ExtrudeGeometry,
  HemisphereLight, Mesh, MeshStandardMaterial, PerspectiveCamera,
  Scene, Shape, WebGLRenderer,
} from 'three';

function createStarGeometry() {
  const outline = new Shape();
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? 1 : 0.46;
    const angle = Math.PI / 2 + i * Math.PI / 5;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) outline.moveTo(x, y);
    else outline.lineTo(x, y);
  }
  outline.closePath();
  const geometry = new ExtrudeGeometry(outline, {
    depth: 0.18, bevelThickness: 0.07, bevelSize: 0.07, bevelSegments: 3,
  });
  geometry.translate(0, 0, -0.09);
  return geometry;
}

export function startFoundationScene(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: false });
  if (!context) throw new Error('WebGL 2 is unavailable');

  const renderer = new WebGLRenderer({ canvas, context });
  renderer.toneMapping = ACESFilmicToneMapping;
  const scene = new Scene();
  scene.background = new Color('#101a30');

  const camera = new PerspectiveCamera(34, 1, 0.1, 30);
  const geometry = createStarGeometry();
  const material = new MeshStandardMaterial({
    color: '#d58932', roughness: 0.29, metalness: 0.28,
  });
  const star = new Mesh(geometry, material);
  star.rotation.set(-0.12, -0.28, -0.08);
  scene.add(star, new HemisphereLight('#ffdcb3', '#324478', 1.6));

  const key = new DirectionalLight('#fff0d5', 3.1);
  key.position.set(-3, 4, 4);
  scene.add(key);
  const rim = new DirectionalLight('#89afff', 2.4);
  rim.position.set(3, 1, -2);
  scene.add(rim);

  function draw() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;
    camera.aspect = width / height;
    camera.position.set(0, 0, Math.max(5.5, 4.4 / camera.aspect));
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    renderer.render(scene, camera);
    canvas.dataset.rendered = 'true';
  }

  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
  draw();

  return () => {
    observer.disconnect();
    geometry.dispose();
    material.dispose();
    renderer.dispose();
  };
}
