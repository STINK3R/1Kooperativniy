<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/layout.php';

if (current_user()) {
    redirect('/lobby.php');
}
// The game has no login of its own: a visitor without a session (a link
// from RefSale's catalog, a bookmark) is signed in with the RefSale account
redirect('/enter.php');

render_header('Главная');
?>
<section class="hero">
    <div class="hero-copy">
        <span class="eyebrow">Poker Wars · онлайн-арена на 2–4 игроков</span>
        <h1>Война начинается<br>с одного броска.</h1>
        <p>Премиальный покер на костях: шесть или двенадцать раундов, пять костей и три попытки за ход. Собирайте комбинации, рискуйте и поднимайтесь в рейтинге Poker Wars.</p>
        <div class="hero-actions">
            <a class="btn btn-primary" href="<?= e(app_url('/register.php')) ?>">Начать играть</a>
            <a class="btn btn-secondary" href="<?= e(app_url('/login.php')) ?>">Войти</a>
        </div>
        <div class="hero-stats">
            <span><b>6/12</b> раундов</span>
            <span><b>3</b> броска</span>
            <span><b>2–4</b> игрока</span>
        </div>
    </div>
    <div class="hero-board">
        <div class="floating-die d1"><?= game_icon('dice') ?></div>
        <div class="floating-die d2"><?= game_icon('dice') ?></div>
        <div class="floating-die d3"><?= game_icon('dice') ?></div>
        <div class="poker-card">
            <span>КОМБИНАЦИЯ</span>
            <strong>ФУЛ-ХАУС</strong>
            <small>Три одинаковые + две одинаковые</small>
            <div class="mini-dice"><i>6</i><i>6</i><i>6</i><i>3</i><i>3</i></div>
            <b class="score-badge">+24</b>
        </div>
    </div>
</section>
<section class="feature-grid">
    <article><b><?= game_icon('dice') ?></b><h3>Тактика удержания</h3><p>После каждого броска выбирай кости, которые останутся на столе.</p></article>
    <article><b><?= game_icon('trophy') ?></b><h3>Профиль и рейтинг</h3><p>Получай опыт, повышай уровень и поднимайся в таблице игроков.</p></article>
    <article><b><?= game_icon('friends') ?></b><h3>Друзья и общение</h3><p>Добавляй игроков, переписывайся и встречайся с ними за одним столом.</p></article>
</section>
<?php render_footer(); ?>
