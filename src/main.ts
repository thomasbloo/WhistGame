import '@fontsource/jost/400.css';
import '@fontsource/jost/500.css';
import '@fontsource/jost/700.css';
import '@fontsource/limelight/400.css';
import './ui/style.css';
import { Game } from './app/game';

declare global {
  interface Window { whistRecover(detail: string): void }
}

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const loader = document.querySelector<HTMLElement>('#loader')!;
const bar = loader.querySelector<HTMLElement>('.bar i')!;

async function main(): Promise<void> {
  // Les faces des cartes sont dessinées avec ces polices : il faut les attendre.
  await Promise.all([document.fonts.load('700 80px Jost'), document.fonts.load('400 40px Limelight')]);
  const game = new Game(canvas, document.querySelector<HTMLElement>('#ui')!);
  (window as unknown as { __whist: Game }).__whist = game;
  await game.boot((f) => { bar.style.transform = `scaleX(${f})`; });
  bar.style.transform = 'scaleX(1)';
  loader.classList.add('done');
  setTimeout(() => loader.remove(), 900);
}

main().catch((e: unknown) => {
  console.error(e);
  const webgl = !document.createElement('canvas').getContext('webgl2');
  if (webgl) {
    loader.querySelector('p')!.textContent = 'Ton navigateur ne propose pas WebGL 2, nécessaire au salon en 3D. Essaie une version récente de Chrome, Firefox ou Safari.';
    loader.classList.add('failed');
    return;
  }
  // Une image manquante est signalée par un événement, pas par une erreur.
  const src = e instanceof Event ? (e.target as HTMLImageElement | null)?.src : null;
  window.whistRecover(src ? `Image introuvable : ${new URL(src).pathname.split('/').pop()}` : e instanceof Error ? e.message : String(e));
});
