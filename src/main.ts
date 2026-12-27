import '@fontsource/jost/400.css';
import '@fontsource/jost/500.css';
import '@fontsource/jost/700.css';
import '@fontsource/limelight/400.css';
import './ui/style.css';
import { Game } from './app/game';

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
  loader.querySelector('p')!.textContent = webgl
    ? 'Ton navigateur ne propose pas WebGL 2, nécessaire au salon en 3D. Essaie une version récente de Chrome, Firefox ou Safari.'
    : 'Le salon n’a pas pu ouvrir. Vérifie ta connexion puis recharge la page.';
  loader.classList.add('failed');
});
