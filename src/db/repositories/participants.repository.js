const db = require('../connection');

const insertParticipantStmt = db.prepare(`
  INSERT INTO participants (
    name,
    player,
    lane,
    versus_id,
    terms_accepted,
    photo_filename,
    photo_url,
    user_data_json,
    created_at
  )
  VALUES (
    @name,
    @player,
    @lane,
    @versusId,
    @termsAccepted,
    @photoFilename,
    @photoUrl,
    @userDataJson,
    @createdAt
  )
`);

function createParticipant({ name, player, lane, versusId, termsAccepted, photoFilename, photoUrl, userData }) {
  const result = insertParticipantStmt.run({
    name: name || null,
    player: Number.isFinite(player) ? player : null,
    lane: lane ?? null,
    versusId: versusId ?? null,
    termsAccepted: termsAccepted ? 1 : 0,
    photoFilename: photoFilename || null,
    photoUrl: photoUrl || null,
    userDataJson: JSON.stringify(userData || {}),
    createdAt: new Date().toISOString()
  });

  return result.lastInsertRowid;
}

function getParticipantById(id) {
  return db.prepare('SELECT * FROM participants WHERE id = @id').get({ id });
}

function getLatestParticipantByLaneAndPlayer(lane, player, excludeId = null) {
  const stmt = db.prepare(`
    SELECT * FROM participants
    WHERE lane = @lane AND player = @player
      AND (@excludeId IS NULL OR id != @excludeId)
    ORDER BY created_at DESC
    LIMIT 1
  `);
  return stmt.get({ lane, player, excludeId });
}

// Versus management
function createVersus(lane) {
  const stmt = db.prepare(`INSERT INTO versus (lane, state, created_at) VALUES (@lane, 'waiting', @createdAt)`);
  const result = stmt.run({ lane: lane ?? null, createdAt: new Date().toISOString() });
  return result.lastInsertRowid;
}

function getOpenVersusForLane(lane) {
  const stmt = db.prepare(`
    SELECT * FROM versus
    WHERE lane = @lane AND state = 'waiting' AND (player1_id IS NULL OR player2_id IS NULL)
    ORDER BY created_at ASC
    LIMIT 1
  `);
  return stmt.get({ lane });
}

function getOpenVersusForLaneAndPlayer(lane, playerNumber) {
  const cond = playerNumber === 1 ? 'player1_id IS NULL' : 'player2_id IS NULL';
  const stmt = db.prepare(`
    SELECT * FROM versus
    WHERE lane = @lane AND state = 'waiting' AND ${cond}
    ORDER BY created_at ASC
    LIMIT 1
  `);
  return stmt.get({ lane });
}

function assignParticipantToVersus(versusId, participantId, playerNumber) {
  const col = playerNumber === 1 ? 'player1_id' : 'player2_id';
  const stmt = db.prepare(`UPDATE versus SET ${col} = @pid, updated_at = @now WHERE id = @vid`);
  stmt.run({ pid: participantId, now: new Date().toISOString(), vid: versusId });

  const v = db.prepare('SELECT * FROM versus WHERE id = @id').get({ id: versusId });
  if (v.player1_id && v.player2_id) {
    db.prepare("UPDATE versus SET state = 'ready', updated_at = @now WHERE id = @id").run({ now: new Date().toISOString(), id: versusId });
  }
}

function assignParticipantToVersusAndAttach(versusId, participantId, playerNumber) {
  // Update versus table
  assignParticipantToVersus(versusId, participantId, playerNumber);
  // Attach versus_id to participant record
  db.prepare('UPDATE participants SET versus_id = @vid WHERE id = @pid').run({ vid: versusId, pid: participantId });
}

function getVersusById(id) {
  return db.prepare('SELECT * FROM versus WHERE id = @id').get({ id });
}

function getActiveVersusForLane(lane) {
  const stmt = db.prepare(`
    SELECT * FROM versus
    WHERE lane = @lane AND state IN ('ready', 'running')
    ORDER BY created_at DESC
    LIMIT 1
  `);
  return stmt.get({ lane });
}

function recordFinishTime(versusId, lane, finishTime) {
  const laneUpper = typeof lane === 'string' ? lane.toUpperCase() : null;
  if (!laneUpper || !['LEFT', 'RIGHT'].includes(laneUpper)) {
    throw new Error('Lane must be LEFT or RIGHT');
  }

  const col = laneUpper === 'LEFT' ? 'left_finish_time' : 'right_finish_time';
  const stmt = db.prepare(`UPDATE versus SET ${col} = @time, state = 'running', updated_at = @now WHERE id = @vid`);
  stmt.run({ time: finishTime, now: new Date().toISOString(), vid: versusId });

  // Check if both lanes finished
  const v = db.prepare('SELECT * FROM versus WHERE id = @id').get({ id: versusId });
  if (v.left_finish_time && v.right_finish_time) {
    // Determine winner
    const leftTime = new Date(v.left_finish_time).getTime();
    const rightTime = new Date(v.right_finish_time).getTime();
    const winnerLane = leftTime < rightTime ? 'LEFT' : 'RIGHT';

    db.prepare(`UPDATE versus SET winner_lane = @winner, state = 'finished', updated_at = @now WHERE id = @vid`)
      .run({ winner: winnerLane, now: new Date().toISOString(), vid: versusId });

    return { ...v, winner_lane: winnerLane, bothFinished: true };
  }

  return { ...v, bothFinished: false };
}

module.exports = {
  createParticipant,
  getParticipantById,
  getLatestParticipantByLaneAndPlayer,
  createVersus,
  getOpenVersusForLane,
  getOpenVersusForLaneAndPlayer,
  assignParticipantToVersus,
  assignParticipantToVersusAndAttach,
  getVersusById,
  getActiveVersusForLane,
  recordFinishTime,
};
