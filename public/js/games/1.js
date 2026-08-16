window.game = {
    render(state, my_role) {
        let board = document.getElementById('game-board');
        board.innerHTML = '';

        state.board.forEach((cell, i) => {
            let div = document.createElement('div');
            div.className = 'cell';
            div.textContent = cell === 'p1' ? 'X' : cell === 'p2' ? 'O' : '';
            div.addEventListener('click', () => {
                if (!div.dataset.interactive) return;
                if (cell !== null) return;
                send_move({ row: Math.floor(i / 3), col: i % 3 });
            });
            if (!cell) div.dataset.interactive = 'true';
            board.appendChild(div);
        });
    },

    set_interactive(enabled) {
        document.querySelectorAll('#game-board .cell').forEach(div => {
            div.dataset.interactive = enabled ? 'true' : '';
        });
    }
};