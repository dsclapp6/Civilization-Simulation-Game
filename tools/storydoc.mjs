// Prints the whole script of the hero story (src/sim/hero/script.ts) as Markdown: node tools/storydoc.mjs > docs/STORY-SCRIPT.md
// Node 22.6+ strips the types of a .ts file that has only type imports, so the script is read as it is.
import { ACTS, CHAPTERS, SCENES, SIDE_QUESTS, STORY_TITLE } from '../src/sim/hero/script.ts';

const out = [];
const p = (s = '') => out.push(s);
const ROLE = {
  lord: '{lord}', captain: '{captain}', priest: '{priest}', hermit: '{hermit}', rival: '{rival}', king: '{king}', smith: 'the smith', shepherd: 'the shepherd',
  tavern: 'the tavern keeper', merchant: 'the merchant', herald: 'the herald', lady: 'the old woman', you: '{Hero}',
  perrin: 'Perrin', maud: 'Maud', cuddy: 'Old Cuddy',
};
const sceneIds = (ref) => (!ref ? [] : typeof ref === 'string' ? [ref] : ref.map((r) => (r.flag ? `${r.scene} (if ${r.flag})` : r.scene)));
const scene = (id) => {
  const [base] = id.split(' ');
  const s = SCENES.get(base);
  if (!s) return;
  p(`> **${s.title}**${id.includes('(') ? ` _${id.slice(id.indexOf('('))}_` : ''}`);
  p('>');
  for (const l of s.lines) p(l.who === 'narrator' ? `> _${l.text}_` : `> **${ROLE[l.who] ?? l.who}:** ${l.text}`);
  for (const c of s.choices ?? []) {
    p(`> - **Choice: ${c.text}**`);
    for (const l of c.reply ?? []) p(`>   ${l.who === 'narrator' ? `_${l.text}_` : `**${ROLE[l.who] ?? l.who}:** ${l.text}`}`);
  }
  p();
};
const reward = (r) => {
  const bits = [];
  if (r.pence) bits.push(`${r.pence}d`);
  if (r.xp) bits.push(`${r.xp} experience`);
  if (r.renown) bits.push(`${r.renown} renown`);
  if (r.points) bits.push(`${r.points} skill point${r.points === 1 ? '' : 's'}`);
  if (r.items) bits.push(Object.entries(r.items).map(([k, v]) => `${v} (${k})`).join(', '));
  if (r.loot) bits.push(`a ${r.loot} drop`);
  if (r.sharpen) bits.push(`the weapon in hand +${r.sharpen} levels`);
  if (r.horse) bits.push('a horse of your own');
  if (r.crown) bits.push('the crown of the realm');
  if (r.standing) bits.push(`${r.standing.by > 0 ? '+' : '−'}${Math.abs(r.standing.by)} standing at {${r.standing.at}} (${r.standing.why})`);
  if (r.flag) bits.push(`flag \`${r.flag}\``);
  return bits.join(' · ');
};
const steps = (list) => {
  list.forEach((s, i) => {
    const more = [
      s.when ? `only if ${s.when.flag}` : '', s.band?.length ? `with ${s.band.map((b) => ROLE[b] ?? b).join(', ')}` : '',
      s.hours ? `between ${s.hours[0]}:00 and ${s.hours[1]}:00` : '',
    ].filter(Boolean);
    p(`${i + 1}. ${s.text}${more.length ? ` _(${more.join('; ')})_` : ''} \`${s.k}\``);
    if (s.hint) p(`   - Hint: ${s.hint}`);
  });
  p();
  for (const s of list) {
    if (s.k === 'choice') scene(s.scene);
    for (const id of sceneIds(s.scene)) if (s.k !== 'choice' || id !== s.scene) scene(id);
  }
};

p(`# ${STORY_TITLE}: the script`);
p();
p('Generated from `src/sim/hero/script.ts` by `node tools/storydoc.mjs`. Do not edit by hand: see docs/STORY.md for how the story plays.');
p();
p('Names in braces are filled from the world when the tale begins: {lord} your liege, {seat} his seat, {captain} the captain of its garrison, {priest} its priest, {hermit} a monk of the nearest abbey ({abbey}), {rival} the lord of the nearest foreign town ({rivalSeat}), {king} the lord of the greatest city ({court}), {dest} and {town} the nearest places, {held} your first place, {Hero} you ("Sir" once knighted). The captain, Perrin, Maud and Old Cuddy are the tale\'s own people, made for it.');
p();
let act = 0;
for (const c of CHAPTERS) {
  if (c.act !== act) { act = c.act; p(`## ${ACTS[act].title}`); p(); p(`_${ACTS[act].blurb}_`); p(); }
  p(`### ${c.title}`);
  p();
  p(c.blurb);
  p();
  steps(c.steps);
  p(`**Reward:** ${reward(c.reward)}`);
  for (const [flag, r] of Object.entries(c.choiceRewards ?? {})) p(`**If ${flag}:** ${reward(r)}`);
  p();
  for (const id of sceneIds(c.end)) scene(id);
}
p('## Side quests');
p();
for (const q of SIDE_QUESTS) {
  p(`### ${q.title}`);
  p();
  p(`${q.blurb} Told by ${ROLE[q.giver] ?? q.giver}, from level ${q.gate.level}${q.gate.flag ? ` (${q.gate.flag})` : ''}${q.gate.act ? `, from act ${q.gate.act}` : ''}${q.gate.after ? `, after "${q.gate.after}"` : ''}${q.gate.until ? `, until ${q.gate.until}` : ''}. _Source: ${q.source}._`);
  p();
  scene(q.offer);
  steps(q.steps);
  p(`**Reward:** ${reward(q.reward)}`);
  for (const [flag, r] of Object.entries(q.choiceRewards ?? {})) p(`**If ${flag}:** ${reward(r)}`);
  p();
}
process.stdout.write(out.join('\n'));
