let express = require('express');
let pg = require('pg');
let path = require('path');
let session = require('express-session');
let crypto = require('crypto');
let nodemailer = require('nodemailer');
let app = express();

let PORT = 8080;

app.set('view engine', 'ejs');
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public'));
app.use(express.json());


/* ------------------------------------------------------------------ */
/*  Pool et systèmes pour connexion                                   */
/* ------------------------------------------------------------------ */

let pool = new pg.Pool({
    user:     'postgres',
    host:     'localhost',
    database: 'cartouche_db',
    password: 'noot', /* TODO sera à chiffrer après avoir fini de coder le ticket #4 */
    port:     5432,
});

// Pour se rappeler d'un utilisateur, le serveur stocke la session dans sa ram. il envoie un cookie au client, qui contient une SessionID.
// le field "secret" sert à signer le cookie, pour empêcher la falsification de cookie. il devra être chiffré, comme le password du pool.
app.use(session({
    secret:            'cartouche',
    resave:            false,
    saveUninitialized: false,
    cookie:            { maxAge: 1000 * 60 * 60 * 24 }, // 24h
}));

// Pour tester les mails, on vas utiliser mailtrap qui permet de rattraper des mails envoyées
// Mais pour cela il faut un username et un pass unique à chaque compte mailtrap
var transporter = nodemailer.createTransport({
  host: "sandbox.smtp.mailtrap.io",
  port: 2525,
  auth: {
    user: "f614c852a283f2",
    pass: "4f6e358610f074"
  }
});

function hash_password(plaintext_password) {
    return crypto.createHash('sha256').update(plaintext_password).digest('hex');
}

async function send_invite_mail(to, sender_username, game_title, datetime) {
    let date = new Date(datetime).toLocaleDateString('fr-FR');
    let time = new Date(datetime).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

    await transporter.sendMail({
        from: '"Monsieur Cartouche" <no-reply@cartouche.com>',
        to,
        subject: 'Invitation sur Monsieur Cartouche',
        text: `L'utilisateur ${sender_username} vous invite à une partie de ${game_title} le ${date} à ${time}`
    });
}

// récupère les infos de session de notre client, et les stocke dans locals
// locals est l'ensemble des variables locales, et on y ajoute une variable user qui reprends le contenu de req.session.user
app.use((req, res, next) => {
    res.locals.user = req.session.user || null;
    next();
});

// fonction qui renvoie vers /login si l'on n'est pas connecté et qu'on essaie d'accéder à une page comme /compte en get
function is_logged_in(req, res, next) {
    if (!req.session.user) { return res.redirect('/login'); }
    next();
}

//Fonction renvoyant le statut du joueur en fonction de sa dernière activité
function get_user_status(user) {
    let online = user.last_seen &&
        new Date(user.last_seen) > Date.now() - 30000;

    let busy = user.current_game_played !== null;

    if (!online) return 'offline';
    if (busy) return 'busy';
    if (user.available) return 'available';
    return 'idle';
}




/* ------------------------------------------------------------------ */
/*  Cleanup de la database au lancement du serveur                    */
/* ------------------------------------------------------------------ */

async function cleanup_on_start() {
    await pool.query('DELETE FROM chat_messages');
    await pool.query(`DELETE FROM matches`);
    await pool.query(`DELETE FROM rencontre`);
    await pool.query(`DELETE FROM chat_messages`);
    await pool.query(`UPDATE users SET current_game_played = NULL, online = false`);
}

cleanup_on_start();






/* ------------------------------------------------------------------ */
/*  Ping pour Online/Offline                                          */
/* ------------------------------------------------------------------ */

app.post('/ping', is_logged_in, async (req, res) => {
    await pool.query('UPDATE users SET last_seen = NOW() WHERE id = $1', [req.session.user.id]);
    res.json({ ok: true });
});

setInterval(async () => {
    // Récupère les users qui n'ont pas pingé depuis 60 secondes
    let inactive = await pool.query(`SELECT id FROM users WHERE online = TRUE AND (last_seen IS NULL OR last_seen < NOW() - INTERVAL '300 seconds')`);

    for (let user of inactive.rows) {
        // Forfait si le joueur est dans un match actif
        await pool.query(`UPDATE matches SET status = CASE WHEN id_p1 = $1 THEN 2 ELSE 1 END WHERE (id_p1 = $1 OR id_p2 = $1) AND status = 0`, [user.id]);
        // Nettoyage général des infos du joueur
        await pool.query(`UPDATE users SET online = FALSE, current_game_played = NULL WHERE id = $1`, [user.id]);
        // Supprime ses invitations en attente
        await pool.query(`DELETE FROM rencontre WHERE id_sender = $1 OR id_receiver = $1`, [user.id]);
    }
}, 10_000); // vérifie toutes les 10 secondes

let match_timers = {};

/**
 * Fonction servant à réinitialiser le timer d'un match pour permettre la mis à jour en cas
 * d'inactivité d'un des joueur (et pour éviter que d'avoir des joueurs encore en match
 * après la fin du match)
 * @param {*} match_id 
 * @param {*} current_turn 
 * @param {*} id_p1 
 * @param {*} id_p2 
 * @param {*} id_game 
 */
function start_match_timer(match_id, current_turn, id_p1, id_p2, id_game) {
    if (match_timers[match_id]) {
        clearInterval(match_timers[match_id].timeout);
    }

    let turn_start = Date.now();

    match_timers[match_id] = {
        current_turn, id_p1, id_p2, id_game, turn_start,
        timeout: setInterval(async () => {
            let elapsed = Date.now() - turn_start;
            if (elapsed < 30000){return;}

            clearInterval(match_timers[match_id].timeout);

            let loser_id  = current_turn;
            let winner_id = id_p1 === loser_id ? id_p2 : id_p1;
            let status    = id_p1 === winner_id ? 1 : 2;

            await pool.query('UPDATE matches SET status = $1 WHERE id = $2 AND status = 3',[status, match_id]);

            for (let player_id of [id_p1, id_p2]) {
                let won = player_id === winner_id ? 1 : 0;
                let existing = await pool.query('SELECT id FROM played_games WHERE id_users = $1 AND id_game = $2', [player_id, id_game]);
                if (existing.rows.length === 0) {
                    await pool.query('INSERT INTO played_games (id_game, id_users, played_game, win_game) VALUES ($1, $2, 1, $3)', [id_game, player_id, won]);
                } else {
                    await pool.query('UPDATE played_games SET played_game = played_game + 1, win_game = win_game + $1 WHERE id_users = $2 AND id_game = $3',  [won, player_id, id_game]);
                }
            }

            await pool.query('UPDATE users SET current_game_played = NULL WHERE id = $1 OR id = $2', [id_p1, id_p2]);

            delete match_timers[match_id];
        }, 1000)
    };
}






/* ------------------------------------------------------------------ */
/*  Login / Logout                                                    */
/* ------------------------------------------------------------------ */
app.get('/login', (req, res) => {
    if (req.session.user) return res.redirect('/'); // on ne peut pas se re-login, on redirige sur le home
    res.render('login', { error: null });
});

app.post('/login', async (req, res) => {
    let username = req.body.username;
    let password_hash = hash_password(req.body.password);

    try {
        let result = await pool.query('SELECT * FROM users WHERE username = $1 AND password = $2', [username, password_hash]);

        if (result.rows.length === 0) {
            return res.render('login', { error: 'Username ou mot de passe incorrect.' });
        }
        
        let user_entry = result.rows[0]; // la ligne dans la table users de la database cartouche_db

        // marquer le user comme connecté
        await pool.query('UPDATE users SET online = TRUE, last_seen = NOW() WHERE id = $1', [user_entry.id]);

        // quand on se connecte au site, un SessionID est affecté automatiquement, qui est envoyé au client dans un cookie.
        // Ici, on "modifie le dossier correspondant au SessionID", "dossier" qui a été créé via le app.use(session(...))
        // dans la partie "Pool et systèmes pour connexion" de ce script.
        // C'est donc le serveur qui se rappelle si l'utilisateur est connecté ou pas, via req.session.user
        req.session.user = {
            id: user_entry.id,
            username: user_entry.username,
        };

        res.redirect('/');

    } catch (err) {
        console.error('Erreur login:', err);
        res.render('login', { error: 'Erreur serveur lors de la connexion.' });
    }
});


app.post('/logout', async (req, res) => {
    try {
        if (req.session.user) {
            await pool.query('UPDATE users SET online = FALSE WHERE id = $1',[req.session.user.id]);
        }
        req.session.destroy();
        res.redirect('/');
    } catch (err) {
        console.error('Erreur logout:', err);
        res.redirect('/');
    }
});






/* ------------------------------------------------------------------ */
/*  Routes sans connexion                                             */
/* ------------------------------------------------------------------ */

app.get('/', (req, res, next) => {
    res.render('home.ejs');
});

app.get('/games', async (req, res) => {
    let result = await pool.query('SELECT * FROM games');
    res.render('games', { games: result.rows });
});

app.get('/game/:id', async (req, res) => {
    let id = parseInt(req.params.id);

    let game_result = await pool.query(
        'SELECT * FROM games WHERE id = $1',
        [id]
    );

    if (game_result.rows.length === 0) {
        return res.status(404).render('404');
    }

    let game = game_result.rows[0];

    // joueurs qui veulent jouer à ce jeu
    let interested_players = await pool.query(`SELECT u.id, u.username, u.online, u.available, u.current_game_played, g.title FROM users u
        JOIN wished_games w ON w.id_users = u.id LEFT JOIN games g ON g.id = u.current_game_played WHERE w.id_game = $1`, [id]);

    // tous les joueurs
    let all_players = await pool.query(`SELECT u.id, u.username, u.online, u.available, u.current_game_played, g.title FROM users u
        LEFT JOIN games g ON g.id = u.current_game_played`);

    res.render('game', {
        game,
        interested_players: interested_players.rows,
        all_players: all_players.rows,
        current_path: `/game/${id}`
    });
});

app.get('/players', async (req, res) => {
    let online_players = await pool.query(`
        SELECT u.id, u.username, u.available, g.title FROM users u LEFT JOIN games g ON g.id = u.current_game_played WHERE u.online = TRUE`);

    let all_players = await pool.query(`
        SELECT u.id, u.username, u.available, u.online, g.title FROM users u LEFT JOIN games g ON g.id = u.current_game_played`);

    let played_games_result = await pool.query(`
        SELECT pg.id_users, pg.id_game, g.title, pg.played_game, pg.win_game FROM played_games pg 
        JOIN games g ON g.id = pg.id_game GROUP BY pg.id_users, pg.id_game, g.title, pg.played_game, pg.win_game`);

    let stats_by_player = {};
    for(let row of played_games_result.rows){
        if(!stats_by_player[row.id_users]){
            stats_by_player[row.id_users] = [];
        }

        stats_by_player[row.id_users].push({
            title: row.title,
            played_game: parseInt(row.played_game),
            win_game: parseInt(row.win_game)
        });
    }

    let client_wished_games_ids = [];
    if (req.session.user) {
        let result = await pool.query('SELECT id_game FROM wished_games WHERE id_users = $1', [req.session.user.id]);
        client_wished_games_ids = result.rows.map(r => r.id_game); // map pour retirer la structure key:value et avoir un simple tab
    }

    let wished_games_table = await pool.query('SELECT wg.id_users, wg.id_game, g.title FROM wished_games wg JOIN games g ON g.id = wg.id_game');

    res.render('players', { online_players: online_players.rows, all_players: all_players.rows, stats_by_player, client_wished_games_ids, wished_games_table: wished_games_table.rows });
});

app.get('/register', (req, res) => {
    if (req.session.user) return res.redirect('/');
    res.render('register', { error: null });
});

app.post('/register', async (req, res) => {
    let username = req.body.username;
    let email    = req.body.email;
    let password_hash = hash_password(req.body.password);

    try {
        let username_or_email_already_in_use = await pool.query('SELECT id FROM users WHERE username = $1 OR email = $2', [username, email]);

        if (username_or_email_already_in_use.rows.length > 0) {
            return res.render('register', { error: 'Username ou email déjà utilisé(s) pour un autre compte.' });
        }

        // vérification si le username est valide
        let username_is_valid = true;
        const invalid_chars = [' ', '@', '!', '?', '#', '$', '%', '^', '&', '*', '(', ')', '+', '=', '<', '>', '/', '\\', '|', '[', ']', '{', '}', ',', '.', ':', ';', '"', "'"];
        username_array = username.split('');

        // de base j'aurais utilisé un forEach, mais apparemment on ne peut pas break; dans un forEach...
        for (const char of username_array) {
            if (invalid_chars.includes(char) || char.charCodeAt(0) > 127) {
                username_is_valid = false;
                break;
            }
        }

        if (!username_is_valid) {
            return res.render('register', { error: 'Nom d\'utilisateur invalide. Réessayez.' });
        }
        await pool.query('INSERT INTO users (username, email, password) VALUES ($1, $2, $3)', [username, email, password_hash]);
        res.redirect('/login'); // Maybe TODO : ajouter un message sur /login qui affiche que le compte a été créé avec succès. 

    } catch (err) {
        console.error('Erreur register:', err);
        res.render('register', { error: 'Erreur serveur dans le post/register.' });
    }
});







/* ------------------------------------------------------------------ */
/*  Routes avec connexion                                             */
/* ------------------------------------------------------------------ */
app.get('/account', is_logged_in, async (req, res) => {
    let account = await pool.query('SELECT * FROM users WHERE id = $1', [req.session.user.id]);
    /*Pour chaque jeu, on affiche un toggle-btn-group qui permets de ajouter/enlever un jeu de sa liste personnelle. */
    let all_games = await pool.query('SELECT * FROM games');
    let wished_games = await pool.query('SELECT id_game FROM wished_games WHERE id_users = $1', [req.session.user.id]);
    res.render('account', { account: account.rows[0], all_games: all_games.rows, wished_games: wished_games.rows });
});

app.post('/account/jeux/:id_game', is_logged_in, async (req, res) => {
    let id_game = parseInt(req.params.id_game);
    let is_wished  = req.body.wished === 'true';

    if (is_wished) {
        // vérifier avant si l'entrée n'est pas déjà présente
        let result = await pool.query('SELECT id FROM wished_games WHERE id_game = $1 AND id_users = $2', [id_game, req.session.user.id]);

        if (result.rows.length === 0) { await pool.query('INSERT INTO wished_games (id_game, id_users) VALUES ($1, $2)', [id_game, req.session.user.id]);}
    } else {
        await pool.query('DELETE FROM wished_games WHERE id_game = $1 AND id_users = $2', [id_game, req.session.user.id]);
    }
    
    res.redirect('/account');
});


app.post('/account/disponibilite', is_logged_in, async (req, res) => {
    let available = req.body.available === 'true';
    await pool.query('UPDATE users SET available = $1 WHERE id = $2', [available, req.session.user.id]);
    res.redirect('/account');
});






/* ------------------------------------------------------------------ */
/*   Invitations                                                      */
/* ------------------------------------------------------------------ */

app.post('/invite', is_logged_in, async (req, res) => {
    let sender = req.session.user.id;
    let receiver = parseInt(req.body.receiver_id);
    let game = parseInt(req.body.game_id);

    if (!receiver || !game || sender === receiver) {
        return res.json({ success: false });
    }

    let receiver_result = await pool.query('SELECT available, current_game_played, online, email, username FROM users WHERE id = $1', [receiver]);

    if (receiver_result.rows.length === 0) {
        return res.json({ success: false });
    }

    let receiver_data = receiver_result.rows[0];

    let is_online = receiver_data.online;

    if (!is_online && is_online !== undefined) {
        return res.json({success: true, redirect_mail: true});
    }

    let is_available = receiver_data.available && receiver_data.current_game_played === null;
    let is_busy = !is_available && is_online;

    let existing = await pool.query(`SELECT id FROM rencontre WHERE id_sender = $1 AND id_receiver = $2 AND status IN (0,3)`, [sender, receiver]);

    if (existing.rows.length > 0) {
        return res.json({ success: false, reason: 'already_invited' });
    }

    try {
        if(is_busy){
            await pool.query(`INSERT INTO rencontre (id_game, id_sender, id_receiver, status) VALUES ($1, $2, $3, 3)`, [game, sender, receiver]);
        }
        else await pool.query(`INSERT INTO rencontre (id_game, id_sender, id_receiver) VALUES ($1, $2, $3)`, [game, sender, receiver]);

        return res.json({ success: true});

    } catch (err) {
        console.error(err);
        return res.json({success: false });
    }
});

app.post('/invite/respond', is_logged_in, async (req, res) => {
    let invite_id = parseInt(req.body.invite_id);
    let action = parseInt(req.body.action); // 1 = accepté, 2 = refusé

    let result = await pool.query(`UPDATE rencontre SET status = $1 WHERE id = $2 AND id_receiver = $3 RETURNING *`, [action, invite_id, req.session.user.id]);

    if (action === 1 && result.rows.length > 0) {
        let r = result.rows[0];
        let game_logic = require(`./modules/${r.id_game}`);
        let new_match = await pool.query('INSERT INTO matches (id_game, id_p1, id_p2, current_turn, game_state, status) VALUES ($1, $2, $3, $2, $4, 3) RETURNING id',
            [r.id_game, r.id_sender, r.id_receiver, JSON.stringify(game_logic.initial_state())]);
        let m_id = new_match.rows[0].id;
        setTimeout(async () => { await pool.query('DELETE FROM rencontre WHERE id = $1', [invite_id]); }, 11000);
        return res.json({ success: true, match_id: new_match.rows[0].id, id_game: r.id_game });
    }

    res.json({success: true});
});

app.post('/invite/timeout', is_logged_in, async (req, res) => {
    let invite_id = parseInt(req.body.invite_id);
    await pool.query('UPDATE rencontre SET status = 4 WHERE id = $1 AND id_receiver = $2', [invite_id, req.session.user.id]);
    res.json({ success: true });
});

app.get('/invite/accepted', is_logged_in, async (req, res) => {
    let result = await pool.query(`SELECT id AS match_id FROM matches WHERE (id_p1 = $1 OR id_p2 = $1) AND status = 3 ORDER BY id DESC LIMIT 1`,[req.session.user.id]);

    if (result.rows.length > 0) {
        return res.json({ success: true, match_id: result.rows[0].match_id });
    }

    res.json({success: false});
});

app.get('/invite/invitations', is_logged_in, async (req, res) => {
    let result = await pool.query(`SELECT r.id, r.status, u.username, u.online, u.available, u.current_game_played, g.title FROM rencontre r 
        JOIN users u ON u.id = r.id_sender JOIN games g ON g.id = r.id_game WHERE r.id_receiver = $1 AND r.status IN (0,3) ORDER BY r.id DESC`, [req.session.user.id]);

    let invites = [];

    for (let i = 0; i < result.rows.length; i++) {
        let invite = result.rows[i];

        let is_busy = false;

        if (!invite.available || invite.current_game_played !== null) {
            is_busy = true;
        }

        invites.push({id:invite.id, username:invite.username, title:invite.title, status:invite.status, is_busy:is_busy});
    }

    res.json(invites);
});

app.get('/invite/sent', is_logged_in, async (req, res) => {
    let result = await pool.query(`SELECT r.id, r.status, u.username, g.title FROM rencontre r JOIN users u ON u.id = r.id_receiver 
        JOIN games g ON g.id = r.id_game WHERE r.id_sender = $1 AND r.status IN (0, 1, 2, 3, 4) ORDER BY r.id DESC`, [req.session.user.id]);
    res.json(result.rows);
});

app.post('/invite/seen', is_logged_in, async (req, res) => {
    let invite_id = parseInt(req.body.invite_id);
    await pool.query(`DELETE FROM rencontre WHERE id = $1 AND id_sender = $2`, [invite_id, req.session.user.id]);
    res.json({success: true});
});

app.get('/mail', is_logged_in, async (req, res) => {
    let to = req.query.to; //Destinataire
    let game_id = req.query.game; //ID du jeu pour l'invitation
    let return_page = req.query.from || '/'; //Page où rediriger après le mail
    let sender = req.session.user;

    let user = await pool.query('SELECT username, email FROM users WHERE id = $1', [to]);

    if (user.rows.length === 0) {
        return res.redirect('/');
    }

    let game_result = await pool.query('SELECT id, title FROM games WHERE id = $1', [game_id]);

    res.render('mail', {target:user.rows[0], sender:sender, return_page:return_page, to:to, game:game_result.rows[0]});
});

app.post('/mail/send', is_logged_in, async (req, res) => {
    let {to,sender_username,game_title,date,time,return_to} = req.body;

    let datetime = `${date} ${time}`;

    try {
        await send_invite_mail(to, sender_username, game_title, datetime);
        res.redirect(return_to || '/');
    } catch (err) {
        console.error(err);
        res.redirect('/');
    }
});








/* ------------------------------------------------------------------ */
/*   Matches                                                          */
/* ------------------------------------------------------------------ */

app.get('/match/current', is_logged_in, async (req, res) => {
    let user_id = req.session.user.id;

    let result = await pool.query(`
        SELECT * FROM matches 
        WHERE (id_p1 = $1 OR id_p2 = $1)
        AND status = 3
        LIMIT 1
    `, [user_id]);

    if (result.rows.length === 0) {
        return res.json({ success: false });
    }

    res.json({
        success: true,
        match_id: result.rows[0].id
    });
});

app.post('/match/confirmation', is_logged_in, async (req, res) => {
    let match_id = parseInt(req.body.match_id);
    let user_id  = req.session.user.id;
    let match = await pool.query('SELECT * FROM matches WHERE id = $1', [match_id]);
    if (match.rows.length === 0) {return res.json({ success: false });}

    let m = match.rows[0];
    if (m.id_p1 !== user_id && m.id_p2 !== user_id) {return res.json({ success: false });}

    if(user_id === m.id_p1){
        await pool.query(`UPDATE matches SET p1_ready = TRUE WHERE id = $1`, [match_id]);
    }
    else await pool.query(`UPDATE matches SET p2_ready = TRUE WHERE id = $1`, [match_id]);
    let updated = await pool.query('SELECT * FROM matches WHERE id = $1', [match_id]);
    let u = updated.rows[0];
    let ready = u.p1_ready && u.p2_ready;

    if (ready) {
        await pool.query(`UPDATE matches SET status = 0 WHERE id = $1`, [match_id]);
        await pool.query(`UPDATE users SET current_game_played = $1 WHERE id = $2 OR id = $3`, [u.id_game, u.id_p1, u.id_p2]);
        start_match_timer(match_id, u.id_p1, u.id_p2, u.id_game);
    }

    console.log("MATCH AFTER UPDATE:", u.p1_ready, u.p2_ready);

    res.json({ success: true, ready });
});

app.get('/match/status', is_logged_in, async (req, res) => {
    let match_id = parseInt(req.query.match_id);
    let result = await pool.query('SELECT * FROM matches WHERE id = $1', [match_id]);
    if (result.rows.length === 0) {return res.json({ success: false });}
    let m = result.rows[0];
    let ready = m.p1_ready && m.p2_ready;
    res.json({success: true,ready,status: m.status});
});

app.get('/match/:id', is_logged_in, async (req, res) => {
    let id = parseInt(req.params.id);

    let result = await pool.query(`SELECT m.*, g.title, u1.username AS p1_username, u2.username AS p2_username FROM matches m
        JOIN games g ON g.id = m.id_game JOIN users u1 ON u1.id = m.id_p1 JOIN users u2 ON u2.id = m.id_p2 WHERE m.id = $1`, [id]);

    if (result.rows.length === 0) return res.status(404).render('404');

    let match = result.rows[0];

    //console.log("MATCH STATUS:", match.status);
    if (match.status === 3) {
        return res.render('match_waiting', {match});
    }

    if (match.id_p1 !== req.session.user.id && match.id_p2 !== req.session.user.id) {
        return res.redirect('/');
    }

    res.render('match', {match});
});

app.get('/match/:id/state', is_logged_in, async (req, res) => {
    let id = parseInt(req.params.id);
    let result = await pool.query('SELECT * FROM matches WHERE id = $1', [id]);

    if (result.rows.length === 0) return res.json({ success: false });

    let match = result.rows[0];

    if (match.id_p1 !== req.session.user.id && match.id_p2 !== req.session.user.id) {
        return res.json({ success: false });
    }

    let ready = match.p1_ready && match.p2_ready;

    let timer_data = match_timers[id];
    let remaining = null;

    if (timer_data) {
        let elapsed = Date.now() - timer_data.turn_start;
        remaining = Math.max(0, Math.ceil((30000 - elapsed) / 1000));
    }

    res.json({success: true, current_turn: match.current_turn, game_state: match.game_state,status: match.status, remaining_time: remaining, ready});
});

app.post('/match/:id/play', is_logged_in, async (req, res) => {
    let id = parseInt(req.params.id);
    let result = await pool.query('SELECT * FROM matches WHERE id = $1', [id]);

    if (result.rows.length === 0) return res.json({ success: false });

    let match = result.rows[0];

    if (match.current_turn !== req.session.user.id) {
        return res.json({ success: false, reason: 'not_your_turn' });
    }

    if (match.status !== 0) {
        return res.json({ success: false, reason: 'game_over' });
    }

    let action = req.body.action;
    let my_role = match.id_p1 === req.session.user.id ? 'p1' : 'p2';
    let next_turn = match.id_p1 === req.session.user.id ? match.id_p2 : match.id_p1;

    let game_logic = require(`./modules/${match.id_game}`);
    let result_state = game_logic.apply_move(match.game_state, action, my_role);

    if (!result_state.valid) {
        return res.json({ success: false, reason: 'invalid_move' });
    }

    let new_turn = result_state.status === 0 ? next_turn : match.current_turn;
    await pool.query('UPDATE users SET current_game_played = NULL WHERE id = $1 OR id = $2',[match.id_p1, match.id_p2]);

    await pool.query('UPDATE matches SET game_state = $1, current_turn = $2, status = $3 WHERE id = $4',
        [JSON.stringify(result_state.state), new_turn, result_state.status, id]);

    if (result_state.status !== 0) {
        let winner_id = result_state.status === 1 ? match.id_p1 : result_state.status === 2 ? match.id_p2 : null;

        for (let player_id of [match.id_p1, match.id_p2]) {
            let won = winner_id === player_id ? 1 : 0;
            let existing = await pool.query('SELECT id FROM played_games WHERE id_users = $1 AND id_game = $2', [player_id, match.id_game]);
            await pool.query('UPDATE matches SET status = 4 WHERE id = $1', [id]);
            if (existing.rows.length === 0) {
                await pool.query('INSERT INTO played_games (id_game, id_users, played_game, win_game) VALUES ($1, $2, 1, $3)', [match.id_game, player_id, won]);
            } else {
                await pool.query('UPDATE played_games SET played_game = played_game + 1, win_game = win_game + $1 WHERE id_users = $2 AND id_game = $3', [won, player_id, match.id_game]);
            }
        }
    }

    else {
        if (result_state.status === 0) {
            start_match_timer(id, new_turn, match.id_p1, match.id_p2, match.id_game);
        }
    }

    res.json({ success: true, status: result_state.status });
});


app.get('/match/:id/end', is_logged_in, async (req, res) => {
    let id = parseInt(req.params.id);
    // On récupère toutes les infos du match (m.*), nom du jeu et usernames à partir de leurs IDs
    let result = await pool.query(` SELECT m.*, g.title AS game_title, u1.username AS p1_username, u2.username AS p2_username 
                                    FROM matches m JOIN games g  ON g.id  = m.id_game JOIN users u1 ON u1.id = m.id_p1 JOIN users u2 ON u2.id = m.id_p2 WHERE m.id = $1`, [id]);
    
    // techniquement débatable la redirection. si on supprime un des users, il considère que le match n'a jamais existé en quelque sorte, en terme de réponse. 
    // mais il me faut un return
    if (result.rows.length === 0) return res.status(404).render('404');

    let match = result.rows[0];

    // auth, vérifier que le joueur était là pendant le match
    if (match.id_p1 !== req.session.user.id && match.id_p2 !== req.session.user.id) return res.redirect('/');

    res.render('match-end', { match });
});

app.post('/match/:id/abandon', is_logged_in, async (req, res) => {
    let id = parseInt(req.params.id);
    let user_id = req.session.user.id;

    // On va récupérer le match actuel, définir le gagnant / perdant en fonction du user qui a fait la requête au post, affecter dans la db les modifs et rediriger les users
    // vers la page de fin de jeu une fois prête.
    let result = await pool.query('SELECT * FROM matches WHERE id = $1', [id]);
    if (result.rows.length === 0) return res.redirect('/');

    let match = result.rows[0];

    // Bloquer l'accès si le client n'a pas joué ce match
    if (match.id_p1 !== user_id && match.id_p2 !== user_id) return res.redirect('/');
    if (match.status !== 0) return res.redirect(`/match/${id}/end`);

    // 0 = match en cours, 1 = p1 a gagné, 2 = p2 a gagné
    let status = match.id_p1 === user_id ? 2 : 1;
    let winner_id = match.id_p1 === user_id ? match.id_p2 : match.id_p1;

    await pool.query('UPDATE matches SET status = $1 WHERE id = $2', [status, id]);
    await pool.query('UPDATE users SET current_game_played = NULL WHERE id = $1 OR id = $2', [match.id_p1, match.id_p2]);

    // Mise a jour des statistiques : nombre de parties, nombre de victoires
    for (let player_id of [match.id_p1, match.id_p2]) {
        let is_winner = (player_id === winner_id ? 1 : 0);
        // Vérifier si le joueur avait déjà une stat auparavant
        let existing = await pool.query('SELECT id FROM played_games WHERE id_users = $1 AND id_game = $2', [player_id, match.id_game]);
        if (existing.rows.length === 0) {
            await pool.query('INSERT INTO played_games (id_game, id_users, played_game, win_game) VALUES ($1, $2, 1, $3)', [match.id_game, player_id, is_winner]);
        } else {
            await pool.query('UPDATE played_games SET played_game = played_game + 1, win_game = win_game + $1 WHERE id_users = $2 AND id_game = $3', [is_winner, player_id, match.id_game]);
        }
    }

    if (match_timers[id]) {
        clearInterval(match_timers[id].timeout);
        delete match_timers[id];
    }

    res.redirect(`/match/${id}/end`);
});


// Renvoie les nouveaux messages à ajouter au chat. Celui qui get envoie la date du dernier message qu'il possède, on envoie les suivants. 
app.get('/match/:id/chat', is_logged_in, async (req, res) => {
    let id = parseInt(req.params.id);
    let last_message_date = parseInt(req.query.last_message_date) || 0;

    // Messages après last_message_date
    let result = await pool.query(`
        SELECT c.id, c.comments, c.send_date, u.username
        FROM chat_messages c JOIN users u ON u.id = c.id_user WHERE c.id_match = $1 AND c.id > $2 ORDER BY c.id ASC
        `, [id, last_message_date]);

    res.json({ success: true, messages: result.rows });
});

// Ajoute un message à la base de données, la query pour mettre à jour le chat se fera automatiquement sur un setInterval de 500.
app.post('/match/:id/chat', is_logged_in, async (req, res) => {
    let id = parseInt(req.params.id);
    let user_id = req.session.user.id;
    let message = req.body.user_input;

    if (!message || message === '') return res.json({ success: false });

    // Vérification si l'utilisateur joue / a joué ce match (TODO : il faudrait ajouter une verif si le match est déjà terminé mais c'est du + et pas le temps)
    let match = await pool.query('SELECT id FROM matches WHERE id = $1 AND (id_p1 = $2 OR id_p2 = $2)', [id, user_id]);
    if (match.rows.length === 0) return res.json({ success: false });

    await pool.query('INSERT INTO chat_messages (id_match, id_user, comments) VALUES ($1, $2, $3)', [id, user_id, message]);
    res.json({ success: true });
});











app.use((req, res) => {
    res.status(404).render('404');
});

app.listen(PORT, () => {
    console.log(`Serveur lancé sur http://localhost:${PORT}`);
}).on('error', (err) => {
    console.error('Erreur serveur:', err);
});