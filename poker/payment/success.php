<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
require __DIR__ . '/../includes/layout.php';
$user = require_auth();
$orderNo = trim((string)($_GET['order'] ?? $_POST['order'] ?? ''));
$stmt = db()->prepare('SELECT * FROM payment_orders WHERE order_no=? AND user_id=? LIMIT 1');
$stmt->execute([$orderNo,(int)$user['id']]);
$order = $stmt->fetch();
render_header('Статус оплаты', 'shop');
?>
<section class="payment-result-card panel <?= $order && $order['status']==='paid' ? 'is-success' : '' ?>">
    <span class="payment-result-icon"><?= $order && $order['status']==='paid' ? '✓' : '◷' ?></span>
    <span class="eyebrow">Заказ <?= e($orderNo ?: '—') ?></span>
    <h1><?= $order && $order['status']==='paid' ? 'Оплата подтверждена' : 'Платёж проверяется' ?></h1>
    <p><?= $order && $order['status']==='paid' ? 'Кости уже начислены на ваш игровой баланс.' : 'Провайдер ещё не прислал финальное подтверждение. Обновите страницу через несколько секунд.' ?></p>
    <div class="payment-result-actions"><a class="btn btn-primary" href="<?= e(app_url('/shop.php')) ?>">Вернуться в магазин</a><a class="btn btn-secondary" href="">Обновить статус</a></div>
</section>
<?php render_footer(); ?>
