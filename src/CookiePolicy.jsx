import React from "react";
import { Link } from "react-router-dom";

const CookiePolicy = () => (
  <div className="container mx-auto max-w-[700px] px-4 py-8">
    <h1 className="mb-4 text-center text-3xl font-bold">
      Политика за бисквитки
    </h1>
    <p className="mb-8 text-center text-sm text-fourth/80">
      Последна актуализация: 29.11.2026 г.
    </p>

    <div className="space-y-8 leading-relaxed text-fourth">
      <section>
        <h2 className="mb-3 text-xl font-semibold">
          Как управляваме избора ви
        </h2>
        <p>
          При първото посещение можете да приемете или откажете аналитичните
          технологии, или да персонализирате избора си. Аналитиката е
          изключена по подразбиране. Можете да промените или оттеглите избора
          си по всяко време от бутона „Бисквитки“ в менюто или от футъра.
        </p>
      </section>

      <section>
        <h2 className="mb-3 text-xl font-semibold">
          Необходими технологии
        </h2>
        <p>
          Запазваме избора ви в локалното хранилище на браузъра под ключа{" "}
          <code>cookieConsent</code>. То съдържа избраната категория и версията
          на записа, както и времето на последната промяна. То не се изпраща
          автоматично към сървъра като бисквитка и остава в браузъра, докато не
          промените избора или не изтриете данните на браузъра. Използва се
          само за запомняне на избора ви.
        </p>
      </section>

      <section>
        <h2 className="mb-3 text-xl font-semibold">
          Аналитични технологии — по избор
        </h2>
        <p>
          Ако дадете съгласие за статистика, Google Tag Manager зарежда Google
          Analytics. При тази категория Google Analytics използва бисквитки{" "}
          <code>_ga</code> и <code>_ga_*</code>, за да измерва посещаемостта и
          използването на сайта. Те се задават само след аналитично съгласие.
          Срокът им зависи от настройките на Google Analytics.
        </p>
      </section>

      <section>
        <h2 className="mb-3 text-xl font-semibold">
          Маркетингови технологии
        </h2>
        <p>
          Към датата на тази политика сайтът не използва маркетингови
          бисквитки или маркетингови тагове. Ако това се промени, ще актуализираме
          тази политика и настройките за съгласие преди активирането им.
        </p>
      </section>

      <section>
        <h2 className="mb-3 text-xl font-semibold">
          Управление през браузъра
        </h2>
        <p>
          Можете също да изтриете локалното хранилище и бисквитките чрез
          настройките на браузъра. Изтриването на <code>cookieConsent</code> ще
          покаже отново банера при следващо посещение. Повече за обработването
          на лични данни има в{" "}
          <Link className="underline" to="/privacy-policy">
            Политиката за поверителност
          </Link>
          .
        </p>
      </section>
    </div>
  </div>
);

export default CookiePolicy;
