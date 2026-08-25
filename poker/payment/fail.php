<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
require __DIR__ . '/../includes/layout.php';
require_auth();
$orderNo = trim((string)($_GET['order'] ?? $_POST['order'] ?? ''));
render_header('Оплата отменена', 'shop');
?>
<section class="payment-result-card panel is-fail"><span class="payment-result-icon">×</span><span class="eyebrow">Заказ <?= e($orderNo ?: '—') ?></span><h1>Оплата не завершена</h1><p>Средства не были подтверждены. Можно вернуться в магазин и повторить оплату другим способом.</p><a class="btn btn-primary" href="<?= e(app_url('/shop.php')) ?>">Вернуться в магазин</a></section>
<?php render_footer(); ?>
