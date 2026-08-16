const ROWS = 3;
const COLS = 3;
const WIN_LENGTH = 3;

//Module de logique de jeu
//
//  +---------------------+
//  |     TIC-TAC-TOE     |
//  +---------------------+
//

module.exports = {

    initial_state() {
        return {board: Array(ROWS * COLS).fill(null)};
    },

    apply_move(state, action, role) {
        let col = parseInt(action.col);
        let row = parseInt(action.row);

        if (!this.is_valid_move(state.board, row, col)) {
            return {valid: false, state, status: 0};
        }

        let new_board = state.board.slice();
        new_board[row * COLS + col] = role;

        let status = this.check_status(new_board);

        return { valid: true, state: { board: new_board }, status };
    },

    is_valid_move(board, row, col) {
        if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return false;
        if (board[row * COLS + col] !== null) return false;
        return true;
    },

    check_status(board) {
        let winner = this.check_winner(board);
        if (winner) return winner === 'p1' ? 1 : 2;
        if (board.every(cell => cell !== null)) return 3;
        return 0;
    },

    check_winner(board) {
        let directions = [
            { dr: 0, dc: 1 },
            { dr: 1, dc: 0 },
            { dr: 1, dc: 1 },
            { dr: 1, dc: -1 },
        ];

        for (let row = 0; row < ROWS; row++) {
            for (let col = 0; col < COLS; col++) {
                let cell = board[row * COLS + col];
                if (!cell) continue;

                for (let { dr, dc } of directions) {
                    if (this.check_direction(board, row, col, dr, dc, cell)) {
                        return cell;
                    }
                }
            }
        }

        return null;
    },

    check_direction(board, row, col, dr, dc, role) {
        for (let i = 1; i < WIN_LENGTH; i++) {
            let r = row + dr * i;
            let c = col + dc * i;

            if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return false;
            if (board[r * COLS + c] !== role) return false;
        }
        return true;
    }
};