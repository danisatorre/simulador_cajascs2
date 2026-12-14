// Eventos de toda la web, en directo: jefe semanal, skin buscada y torneo
const live = require('./live');
const { bossView } = require('./boss');
const { bountyView } = require('./bounty');
const { tournamentView } = require('./tournament');

live.defineTopic('world', async () => ({ boss: await bossView(), bounty: await bountyView(), tournament: await tournamentView() }));
