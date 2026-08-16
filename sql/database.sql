---------------------------------------------------------------------
--  Schéma                                                          -
---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS games (
  id SERIAL PRIMARY KEY,
  title VARCHAR(50) NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(127) NOT NULL,
    email VARCHAR(127) NOT NULL,
    password VARCHAR(255) NOT NULL,
    online BOOLEAN DEFAULT FALSE,
    available BOOLEAN DEFAULT FALSE,
    current_game_played INTEGER REFERENCES games(id),
    last_seen TIMESTAMP
);

CREATE TABLE IF NOT EXISTS matches (
  id SERIAL PRIMARY KEY,
  id_game INTEGER REFERENCES games(id),
  id_p1 INTEGER REFERENCES users(id),
  p1_ready BOOLEAN DEFAULT FALSE,
  id_p2 INTEGER REFERENCES users(id),
  p2_ready BOOLEAN DEFAULT FALSE,
  current_turn INTEGER REFERENCES users(id),
  game_state JSONB,
  status INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS wished_games (
  id SERIAL PRIMARY KEY,
  id_game INTEGER REFERENCES games(id),
  id_users INTEGER REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS played_games (
  id SERIAL PRIMARY KEY,
  id_game INTEGER REFERENCES games(id),
  id_users INTEGER REFERENCES users(id),
  played_game INTEGER,
  win_game INTEGER
);

CREATE TABLE IF NOT EXISTS rencontre (
  id SERIAL PRIMARY KEY,
  id_game INTEGER REFERENCES games(id),
  id_sender INTEGER REFERENCES users(id),
  id_receiver INTEGER REFERENCES users(id),
  status INT DEFAULT 0, -- 0 = en attente / 1 = accepté / 2 = refusé
  match_date TIMESTAMP
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id SERIAL PRIMARY KEY,
  id_match INTEGER REFERENCES matches(id),
  id_user INTEGER REFERENCES users(id),
  send_date TIMESTAMP DEFAULT NOW(),
  comments TEXT
);

---------------------------------------------------------------------
--  Insertions                                                      -
---------------------------------------------------------------------

-- TODO : hacher les password
INSERT INTO users (username, email, password, online, available) VALUES 
('Fuyutaa', 'fuyutaa@cartouche.fr', '848b4f7edbd860e22eb2a1b8f2ffd570569daec7ea8af96bfc51adfc5664d0c8', FALSE, FALSE),
('Beelzebub', 'beelzebub@cartouche.fr', '848b4f7edbd860e22eb2a1b8f2ffd570569daec7ea8af96bfc51adfc5664d0c8', FALSE, FALSE),
('Cartouche', 'cartouche@cartouche.fr', '848b4f7edbd860e22eb2a1b8f2ffd570569daec7ea8af96bfc51adfc5664d0c8', FALSE, TRUE),
('Waluigi', 'cartouche@cartouche.fr', '848b4f7edbd860e22eb2a1b8f2ffd570569daec7ea8af96bfc51adfc5664d0c8', FALSE, FALSE);

INSERT INTO games (title, description) VALUES
('Tic-tac-toe', 'Ce jeu se joue à deux : les joueurs inscrivent à tour de rôle un X ou un O sur une grille de 3 cases sur 3. Le premier joueur à aligner trois de ses symboles sur une ligne horizontale, verticale ou diagonale remporte la partie.'),
('Puissance4',  'Le Puissance 4 est un classique dans le quel vous devez aligner une suite de 4 pions de même couleur sur la grille (verticale, avec gravité) avant le joueur adverse.');