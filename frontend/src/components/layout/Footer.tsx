import { Phone, Mail } from 'lucide-react';
import { Link } from 'react-router-dom';
import TelegramIcon from '../ui/TelegramIcon';

export default function Footer() {
  return (
    <footer className="bg-surface text-text pt-12 pb-7 max-sm:pt-9 max-sm:pb-20 border-t border-border">
      <div className="max-w-[1200px] mx-auto px-5">
        <div className="grid grid-cols-[1.5fr_1fr_1fr] gap-10 mb-10 max-md:grid-cols-2 max-sm:grid-cols-1 max-sm:gap-6">
          <div>
            <div className="text-[22px] font-extrabold mb-2"><span className="text-primary">Кооператив</span> Кокон</div>
            <p className="text-[13px] text-muted leading-relaxed max-w-[260px]">
              Кооператив Кокон. Совместные закупки качественных продуктов по выгодным ценам для участников.
            </p>
            <div className="flex gap-2.5 mt-4">
              <a href="https://t.me/coop1" target="_blank" rel="noreferrer" className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center text-primary hover:bg-[#2CA5E0] hover:text-white transition-all">
                <TelegramIcon size={17} />
              </a>
              <a href="tel:+79200002929" className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center text-primary hover:bg-primary hover:text-white transition-all">
                <Phone size={16} />
              </a>
            </div>
          </div>
          <div>
            <h4 className="text-[13px] font-bold uppercase tracking-wider mb-3.5 text-text">Навигация</h4>
            <div className="flex flex-col gap-2.5">
              <a href={`${import.meta.env.BASE_URL}#products`} className="text-muted text-sm hover:text-primary transition-colors">Каталог</a>
              <a href={`${import.meta.env.BASE_URL}#features`} className="text-muted text-sm hover:text-primary transition-colors">О кооперативе</a>
              <Link to="/forums" className="text-muted text-sm hover:text-primary transition-colors">Форумы</Link>
              <a href={`${import.meta.env.BASE_URL}#reviews`} className="text-muted text-sm hover:text-primary transition-colors">Отзывы</a>
            </div>
          </div>
          <div className="max-sm:hidden">
            <h4 className="text-[13px] font-bold uppercase tracking-wider mb-3.5 text-text">Контакты</h4>
            <div className="flex flex-col gap-2.5">
              <a href="tel:+79200002929" className="text-muted text-sm hover:text-primary transition-colors flex items-center gap-2">
                <Phone size={13} /> +7 920 000-29-29
              </a>
              <a href="mailto:kooperativnomer1@gmail.com" className="text-muted text-sm hover:text-primary transition-colors flex items-center gap-2">
                <Mail size={13} /> kooperativnomer1@gmail.com
              </a>
              <span className="text-light text-[11px] ml-5">Вопросы и коммерческие предложения</span>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between pt-6 border-t border-border max-sm:flex-col max-sm:gap-2 max-sm:text-center">
          <span className="text-[13px] text-light">© 2026 Кооператив Кокон. Все права защищены.</span>
          <span className="text-[13px] text-light">Кооператив Кокон</span>
        </div>
      </div>
    </footer>
  );
}
