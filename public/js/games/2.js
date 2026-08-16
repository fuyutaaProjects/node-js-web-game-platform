window.game = {
    render(state, my_role) {
        let board = document.getElementById('game-board');
        board.innerHTML = '';

        state.board.forEach((cell, i) => {
            let div = document.createElement('div');
            div.className = 'cell';
            div.textContent = cell === 'p1' ? '0' : cell === 'p2' ? '@' : '';
            div.addEventListener('click', () => {
                if (!div.dataset.interactive) return;
                if (cell !== null) return;
                send_move({ row: Math.floor(i / 7), col: i % 7 });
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