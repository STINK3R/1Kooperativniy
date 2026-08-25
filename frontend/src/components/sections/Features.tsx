import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Heart, ShieldCheck, Tag, Headphones, X, Phone, Mail, MessageCircle } from 'lucide-react';
import { useAppStore, useAuthStore } from '../../store';
import { formatPrice } from '../../utils/format';
import { fetchMembers } from '../../api/client';
import TelegramIcon from '../ui/TelegramIcon';
import useScrollLock from '../../hooks/useScrollLock';

export default function Features() {
  const { products } = useAppStore();
  const { user } = useAuthStore();
  const [activePanel, setActivePanel] = useState<string | null>(null);
  useScrollLock(!!activePanel);
  const [members, setMembers] = useState<{ name: string }[]>([]);

  const hitProducts = products.filter(p => p.badge === 'hit' && p.is_available);

  useEffect(() => {
    if (activePanel === 'members' && user) {
      fetchMembers().then(setMembers);
    }
  }, [activePanel, user]);

  const features = [
    {
      id: 'social',
      icon: <Heart size={26} />,
      title: 'Свои помогают своим',
      desc: 'Социальный форум для взаимопомощи участников',
    },
    {
      id: 'members',
      icon: <ShieldCheck size={26} />,
      title: 'Проверенные участники',
      desc: 'Открытый список участников кооператива',
    },
    {
      id: 'prices',
      icon: <Tag size={26} />,
      title: 'Выгодные цены',
      desc: 'Лучшие предложения с пометкой HIT',
    },
    {
      id: 'support',
      icon: <Headphones size={26} />,
      title: 'Поддержка 24/7',
      desc: 'Свяжитесь с администрацией кооператива',
    },
  ];

  return (
    <section id="features" className="py-16 max-sm:py-10">
      <div className="max-w-[1200px] mx-auto px-5">
        <div className="text-center mb-9">
          <span className="inline-block px-3.5 py-1 bg-primary/10 text-primary rounded-full text-xs font-semibold tracking-wider uppercase mb-2.5">
            Преимущества
          </span>
          <h3 className="text-[30px] font-extrabold text-text tracking-tight max-md:text-2xl max-sm:text-[22px]">
            Почему выбирают нас
          </h3>
          <p className="text-[15px] text-muted mt-2 max-sm:text-[13px]">
            Кооператив создан для людей, которые ценят качество и честность
          </p>
        </div>

        <div className="grid grid-cols-4 gap-6 mt-10 max-lg:grid-cols-2 max-sm:grid-cols-1">
          {features.map((f, i) => (
            <motion.button
              key={f.id}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.3, delay: i * 0.06 }}
              whileHover={{ y: -3 }}
              onClick={() => setActivePanel(f.id)}
              className="text-center p-7 rounded-xl border-[1.5px] border-border bg-card hover:border-primary/40 hover:shadow-[0_4px_20px_rgba(107,165,215,0.1)] transition-all cursor-pointer flex flex-col items-center max-sm:text-left max-sm:flex-row max-sm:items-start max-sm:gap-3.5 max-sm:p-5"
            >
              <div className="w-[60px] h-[60px] bg-primary/10 rounded-2xl flex items-center justify-center mb-4 text-primary max-sm:mb-0 max-sm:shrink-0 max-sm:w-12 max-sm:h-12">
                {f.icon}
              </div>
              <div className="flex-1">
                <div className="text-[15px] font-bold text-text mb-2">{f.title}</div>
                <div className="text-[13px] text-muted leading-relaxed mb-3">{f.desc}</div>
                <div className="text-primary text-[13px] font-semibold">
                  Подробнее →
                </div>
              </div>
            </motion.button>
          ))}
        </div>

        {/* Feature Panels */}
        {activePanel && (
          <div className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/55 p-5" onClick={() => setActivePanel(null)}>
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.2 }}
              className="bg-card rounded-2xl p-8 max-w-lg w-full max-h-[80vh] overflow-y-auto relative shadow-2xl border border-border"
              onClick={e => e.stopPropagation()}
            >
              <button onClick={() => setActivePanel(null)} className="absolute top-4 right-4 w-8 h-8 bg-bg rounded-full flex items-center justify-center text-muted hover:bg-red-500/10 hover:text-danger transition-colors cursor-pointer">
                <X size={16} />
              </button>

              {activePanel === 'social' && (
                <>
                  <h3 className="text-xl font-extrabold mb-2">Свои помогают своим</h3>
                  <p className="text-sm text-muted mb-4">Социальный форум кооператива — место для взаимопомощи</p>
                  <div className="bg-bg rounded-lg p-4 text-sm text-muted">
                    <p>Здесь участники могут:</p>
                    <ul className="list-disc pl-5 mt-2 space-y-1">
                      <li>Обменяться рекомендациями по продуктам</li>
                      <li>Помочь друг другу с доставкой</li>
                      <li>Организовать совместные мероприятия</li>
                      <li>Поделиться рецептами и советами</li>
                    </ul>
                    <a href="#forums" onClick={() => setActivePanel(null)} className="inline-block mt-4 text-primary font-semibold hover:underline">
                      Перейти к форумам →
                    </a>
                  </div>
                </>
              )}

              {activePanel === 'members' && (
                <>
                  <h3 className="text-xl font-extrabold mb-2">Участники кооператива</h3>
                  <p className="text-sm text-muted mb-4">Список проверенных участников</p>
                  {user ? (
                    members.length > 0 ? (
                      <div className="grid grid-cols-2 gap-2 max-sm:grid-cols-1">
                        {members.map((m, i) => (
                          <div key={i} className="flex items-center gap-2.5 p-2.5 bg-bg rounded-lg">
                            <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center text-primary text-xs font-bold">
                              {m.name.charAt(0)}
                            </div>
                            <div className="text-[13px] font-medium text-text">{m.name}</div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="bg-bg rounded-lg p-6 text-center text-muted text-sm">Загрузка...</div>
                    )
                  ) : (
                    <div className="bg-bg rounded-lg p-4 text-sm text-muted">
                      <p className="text-center py-6 text-muted">
                        Список участников доступен после авторизации.
                      </p>
                    </div>
                  )}
                </>
              )}

              {activePanel === 'prices' && (
                <>
                  <h3 className="text-xl font-extrabold mb-2">Выгодные цены — HIT</h3>
                  <p className="text-sm text-muted mb-4">Товары с лучшими ценами</p>
                  {hitProducts.length > 0 ? (
                    <div className="space-y-2">
                      {hitProducts.slice(0, 8).map(p => (
                        <div key={p.id} className="flex items-center gap-3 p-3 bg-bg rounded-lg">
                          {p.image_url ? (
                            <img src={p.image_url} alt={p.name} className="w-12 h-12 rounded-lg object-cover" />
                          ) : (
                            <div className="w-12 h-12 bg-border rounded-lg flex items-center justify-center text-light text-lg">🏷</div>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-semibold text-text truncate">{p.name}</div>
                            <div className="text-xs text-muted">{p.description?.slice(0, 40)}</div>
                          </div>
                          <div className="text-sm font-bold text-primary">{formatPrice(p.price)}</div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="bg-bg rounded-lg p-6 text-center text-muted text-sm">
                      Пока нет товаров с пометкой HIT
                    </div>
                  )}
                </>
              )}

              {activePanel === 'support' && (
                <>
                  <h3 className="text-xl font-extrabold mb-2">Поддержка</h3>
                  <p className="text-sm text-muted mb-4">Свяжитесь с администрацией кооператива</p>
                  <div className="space-y-3">
                    <a href="tel:+79200002929" className="flex items-center gap-4 p-4 bg-bg border border-border rounded-xl hover:border-primary transition-all">
                      <div className="w-12 h-12 bg-primary/10 rounded-xl flex items-center justify-center text-primary">
                        <Phone size={22} />
                      </div>
                      <div>
                        <div className="font-bold text-sm text-text">Телефон</div>
                        <div className="text-xs text-muted">+7 920 000-29-29</div>
                      </div>
                    </a>
                    <a href="mailto:kooperativnomer1@gmail.com" className="flex items-center gap-4 p-4 bg-bg border border-border rounded-xl hover:border-primary transition-all">
                      <div className="w-12 h-12 bg-primary/10 rounded-xl flex items-center justify-center text-primary">
                        <Mail size={22} />
                      </div>
                      <div>
                        <div className="font-bold text-sm text-text">Email</div>
                        <div className="text-xs text-muted">kooperativnomer1@gmail.com</div>
                      </div>
                    </a>
                    <a href="https://t.me/kooperativ1" target="_blank" rel="noreferrer" className="flex items-center gap-4 p-4 bg-bg border border-border rounded-xl hover:border-[#2CA5E0] transition-all">
                      <div className="w-12 h-12 bg-[#2CA5E0]/10 rounded-xl flex items-center justify-center text-[#2CA5E0]">
                        <TelegramIcon size={24} />
                      </div>
                      <div>
                        <div className="font-bold text-sm text-text">Telegram</div>
                        <div className="text-xs text-muted">@kooperativ1</div>
                      </div>
                    </a>
                    <button
                      onClick={() => { setActivePanel(null); const btn = document.querySelector('[class*="fixed bottom-20 right-5"]') as HTMLButtonElement; if (btn) btn.click(); }}
                      className="w-full flex items-center gap-4 p-4 bg-gradient-to-r from-primary/5 to-primary/10 border border-primary/20 rounded-xl hover:border-primary/40 transition-all cursor-pointer"
                    >
                      <div className="w-12 h-12 bg-primary/15 rounded-xl flex items-center justify-center text-primary">
                        <MessageCircle size={22} />
                      </div>
                      <div className="text-left">
                        <div className="font-bold text-sm text-primary">Обратиться в чате</div>
                        <div className="text-xs text-muted">Напишите нам прямо на сайте</div>
                      </div>
                    </button>
                  </div>
                </>
              )}
            </motion.div>
          </div>
        )}
      </div>
    </section>
  );
}
