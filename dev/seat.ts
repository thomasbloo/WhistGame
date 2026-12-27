import '@fontsource/jost/700.css';
import { Stage } from '../src/scene/stage';
import { Director } from '../src/scene/director';
import { applyAction, createMatch, projectEvent, projectView, type MatchConfig } from '../src/engine';
import { castById } from '../src/scene/characters/cast';
import { decide } from '../src/bots/bot';

const q = new URLSearchParams(location.search);
await document.fonts.load('700 80px Jost');
const stage = new Stage(document.querySelector('canvas')!);
await stage.load(() => {});
stage.setQuality('haute', true, !q.has('nobloom'));
const n = Number(q.get('n') ?? 4), size = Number(q.get('size') ?? 5);
const ids = (q.get('ids') ?? 'roxie,bruno,victoria,marcel,tony,armand').split(',');
const dress = (id: string) => castById(id).outfit;
await stage.setCast(ids.slice(0, n).map((id) => ({ id, outfit: dress(id) })), 0);
stage.seatLocal();
const config: MatchConfig = { players: ids.slice(0, n).map((name) => ({ name, kind: 'bot', level: 'intermediaire' })), maxHand: size, mode: 'montee', forehead: 'toujours' };
let { state } = createMatch(config, { seed: 5, startAt: size - 1, firstDealer: Number(q.get('dealer') ?? 3) });
const dir = new Director(stage);
const plays = Number(q.get('plays') ?? 0);
for (let i = 0; i < plays; i++) state = applyAction(state, decide(projectView(state, state.deal.active), 'intermediaire', i)).state;
const view = projectView(state, 0);
stage.rig.blind = view.blind;
dir.sync(view);
stage.rig.stance = (q.get('stance') ?? 'neutral') as 'hand';
stage.rig.yaw = Number(q.get('yaw') ?? 0);
if (q.has('sel')) stage.local!.selected = stage.local!.focus = Number(q.get('sel'));
stage.setTurn(state.deal.active);
if (q.has('emote')) for (const a of stage.actors) a.char.playEmote(q.get('emote') as 'saluer');
for (let i = 0; i < Number(q.get('steps') ?? 60); i++) stage.simulate(0.03);
if (q.has('event')) {
  // Avance dans une animation : ?event=<secondes>
  const t = applyAction(state, decide(projectView(state, state.deal.active), 'intermediaire', 1));
  void (async () => { for (const e of t.events) await dir.play(projectEvent(e, 0)); })();
  for (let i = 0; i < Number(q.get('event')) / 0.02; i++) { stage.simulate(0.02); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); }
}
if (q.has('zoom')) { stage.rig.zoomTarget = stage.actors[Number(q.get('zoom'))]!.headPosition(); for (let i = 0; i < 60; i++) stage.simulate(0.03); }
stage.render();
console.warn(JSON.stringify(stage.renderer.info.render));
document.title = 'ready';
