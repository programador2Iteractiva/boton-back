const db = require('../connection');

const insertParticipantStmt = db.prepare(`
  INSERT INTO participants (
    name,
    player,
    lane,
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
    @termsAccepted,
    @photoFilename,
    @photoUrl,
    @userDataJson,
    @createdAt
  )
`);

function createParticipant({ name, player, lane, termsAccepted, photoFilename, photoUrl, userData }) {
  const result = insertParticipantStmt.run({
    name: name || null,
    player: Number.isFinite(player) ? player : null,
    lane: lane ?? null,
    termsAccepted: termsAccepted ? 1 : 0,
    photoFilename: photoFilename || null,
    photoUrl: photoUrl || null,
    userDataJson: JSON.stringify(userData || {}),
    createdAt: new Date().toISOString()
  });

  return result.lastInsertRowid;
}

module.exports = {
  createParticipant
};
