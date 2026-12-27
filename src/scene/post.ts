import { HalfFloatType, Vector2, WebGLRenderTarget, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/** Halo mesuré autour des lampes, puis correspondance des tons. */
export class Post {
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;

  constructor(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, samples: number) {
    const size = renderer.getDrawingBufferSize(new Vector2());
    this.composer = new EffectComposer(renderer, new WebGLRenderTarget(size.x, size.y, { type: HalfFloatType, samples }));
    this.composer.setPixelRatio(1);
    this.bloom = new UnrealBloomPass(new Vector2(size.x / 2, size.y / 2), 0.20, 0.42, 1.7);
    this.composer.addPass(new RenderPass(scene, camera));
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.resize(size.x, size.y);
  }
  resize(w: number, h: number): void {
    this.composer.setSize(w, h);
    this.bloom.setSize(w / 2, h / 2);
  }
  render(): void {
    this.composer.render();
  }
  dispose(): void {
    this.bloom.dispose();
    this.composer.dispose();
  }
}
