const ROWS = 7;
const COLS = 7;
const WIN_LENGTH = 4;

//Module de logique de jeu
//
//  +---------------------+
//  |     PUISSANCE 4     |
//  +---------------------+
//

module.exports = {

    initial_state() {
        return {board: Array(ROWS * COLS).fill(null)};
    },

    apply_move(state, action, role) {
        let col = parseInt(action.col);
        let row = this.get_drop_row(state.board, col);

        if (!this.is_valid_move(state.board, row, col)) {
            return { valid: false, state, status: 0 };
        }

        let new_board = state.board.slice();
        new_board[row * COLS + col] = role;

        let status = this.check_status(new_board);

        return {valid: true, state: {board: new_board}, status};
    },

    get_drop_row(board, col) {
        for (let r = ROWS - 1; r >= 0; r--) {
            if (board[r * COLS + col] === null) return r;
        }
        return -1;
    },

    is_valid_move(board, row, col) {
        if (col < 0 || col >= COLS){return false;}
        if (row < 0){return false;}
        if (board[row * COLS + col] !== null){return false;}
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