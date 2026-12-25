-- One nickname, one player, whatever the letter case. The sign-in address already
-- rules out a second account; this makes the database itself refuse it as well.
create unique index if not exists players_nickname on game.players (lower(nickname));
