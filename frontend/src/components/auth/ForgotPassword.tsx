import { useState } from 'react';
import { Mail, Loader2, ArrowLeft } from 'lucide-react';
import Modal from '../ui/Modal';
import { useAuthStore } from '../../store';
import { forgotPassword } from '../../api/client';

export default function ForgotPassword() {
  const { forgotPasswordOpen, closeForgotPassword, openAuth } = useAuthStore();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleSubmit = async () => {
    if (!email.trim()) { setError('Введите email'); return; }
    setError('');
    setLoading(true);
    const result = await forgotPassword(email.trim());
    setLoading(false);
    if (result.error) { setError(result.error); return; }
    setSuccess('Инструкции по восстановлению пароля отправлены на ваш email.');
  };

  return (
    <Modal
      open={forgotPasswordOpen}
      onClose={closeForgotPassword}
      title="Восстановление пароля"
      subtitle="Введите email, указанный при регистрации"
    >
      {error && (
        <div className="text-[13px] text-danger bg-red-50 px-3.5 py-2.5 rounded-lg mb-4">{error}</div>
      )}
      {success ? (
        <div className="text-center py-6">
          <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-4">
            <Mail size={28} className="text-primary" />
          </div>
          <p className="text-sm text-primary font-semibold mb-2">{success}</p>
          <p className="text-xs text-muted mb-6">Проверьте папку «Спам», если письмо не пришло</p>
          <button
            onClick={() => { closeForgotPassword(); openAuth('login'); setSuccess(''); setEmail(''); }}
            className="flex items-center justify-center gap-2 mx-auto px-6 py-2.5 bg-gradient-to-br from-primary to-primary-light text-white rounded-lg text-sm font-semibold border-none cursor-pointer"
          >
            <ArrowLeft size={16} /> Вернуться к входу
          </button>
        </div>
      ) : (
        <>
          <div className="mb-4">
            <label className="block text-[13px] font-semibold text-text mb-1.5">Email</label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="email@example.com"
              className="w-full px-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary focus:shadow-[0_0_0_3px_rgba(46,125,50,0.1)] transition-all font-[inherit]"
              onKeyDown={e => { if (e.key === 'Enter') handleSubmit(); }}
            />
          </div>
          <button
            onClick={handleSubmit}
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 py-3.5 bg-gradient-to-br from-primary to-primary-light text-white rounded-lg text-[15px] font-bold border-none cursor-pointer hover:-translate-y-0.5 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading ? <Loader2 size={18} className="animate-spin" /> : <Mail size={18} />}
            {loading ? 'Отправляем...' : 'Отправить'}
          </button>
          <div className="text-center mt-4">
            <button
              onClick={() => { closeForgotPassword(); openAuth('login'); }}
              className="text-sm text-primary font-semibold bg-transparent border-none cursor-pointer hover:underline"
            >
              ← Вернуться к входу
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
