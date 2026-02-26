import { Phone, Mail } from 'lucide-react';
import { Link } from 'react-router-dom';
import TelegramIcon from '../ui/TelegramIcon';

export default function Footer() {
  return (
    <footer className="bg-[#1A2332] text-white pt-12 pb-7 max-sm:pt-9 max-sm:pb-20">
      <div className="max-w-[1200px] mx-auto px-5">
        <div className="grid grid-cols-[1.5fr_1fr_1fr] gap-10 mb-10 max-md:grid-cols-2 max-sm:grid-cols-1 max-sm:gap-6">
          <div>
            <div className="text-[22px] font-extrabold mb-2">1Кооперативный</div>
            <p className="text-[13px] text-white/50 leading-relaxed max-w-[260px]">
              Закрытый потребительский кооператив. Совместные закупки качественных продуктов по выгодным ценам для участников.
            </p>
            <div className="flex gap-2.5 mt-4">
              <a href="https://t.me/coop1" target="_blank" rel="noreferrer" className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center text-white hover:bg-[#2CA5E0] transition-all">
                <TelegramIcon size={17} />
              </a>
              <a href="tel:+79200002929" className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center text-white hover:bg-primary transition-all">
                <Phone size={16} />
              </a>
            </div>
          </div>
          <div>
            <h4 className="text-[13px] font-bold uppercase tracking-wider mb-3.5">Навигация</h4>
            <div className="flex flex-col gap-2.5">
              <a href="/#products" className="text-white/50 text-sm hover:text-white transition-colors">Каталог</a>
              <a href="/#features" className="text-white/50 text-sm hover:text-white transition-colors">О кооперативе</a>
              <Link to="/forums" className="text-white/50 text-sm hover:text-white transition-colors">Форумы</Link>
              <a href="/#reviews" className="text-white/50 text-sm hover:text-white transition-colors">Отзывы</a>
            </div>
          </div>
          <div className="max-sm:hidden">
            <h4 className="text-[13px] font-bold uppercase tracking-wider mb-3.5">Контакты</h4>
            <div className="flex flex-col gap-2.5">
              <a href="tel:+79200002929" className="text-white/50 text-sm hover:text-white transition-colors flex items-center gap-2">
                <Phone size={13} /> +7 920 000-29-29
              </a>
              <a href="mailto:kooperativnomer1@gmail.com" className="text-white/50 text-sm hover:text-white transition-colors flex items-center gap-2">
                <Mail size={13} /> kooperativnomer1@gmail.com
              </a>
              <span className="text-white/35 text-[11px] ml-5">Вопросы и коммерческие предложения</span>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between pt-6 border-t border-white/8 max-sm:flex-col max-sm:gap-2 max-sm:text-center">
          <span className="text-[13px] text-white/35">© 2026 1Кооперативный. Все права защищены.</span>
          <span className="text-[13px] text-white/35">Закрытый потребительский кооператив</span>
        </div>
      </div>
    </footer>
  );
}
