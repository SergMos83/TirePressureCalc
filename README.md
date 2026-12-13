# @BikeTPCbot — Tire Pressure Calculator

Telegram Mini App that computes recommended bicycle tire pressure. Built with React + Vite + TypeScript + Tailwind CSS v4 on top of `@telegram-apps/sdk`, with a free tier and a Pro tier (Telegram Stars).

---

## 🇷🇺 О проекте

**@BikeTPCbot** — Telegram Mini App (веб-приложение, открывающееся прямо в Telegram) для расчёта рекомендуемого давления в шинах велосипеда. Пользователь вводит свои параметры — приложение считает давление для переднего и заднего колеса и показывает результат в выбранных единицах.

**Движок v2.0** построен на чистой физике нагрузки на ось: вместо эмпирических множителей «под дисциплину» давление выводится из реального распределения веса и геометрии шины. Учитываемые факторы:

- **Суммарная масса системы** — райдер, велосипед, багаж/рюкзак.
- **Распределение нагрузки по осям** — нагрузка на переднее и заднее колесо по отдельности.
- **Геометрия воздушной камеры** — объём тора шины (torus volume) по ширине шины, ширине обода и эффективной ширине шины на ободе.
- **Площадь контактного пятна** (contact patch) — связь нагрузки, давления и площади опоры.
- **Тип велосипеда и подвески** — MTB hardtail / full-suspension и связанное с этим перераспределение нагрузки.
- **Посадка шины на обод** — переключатель инфляции обода (камерная/бескамерная посадка) в Pro-режиме.

Результат — рекомендованное давление отдельно для переднего и заднего колеса, рассчитанное под конкретную комбинацию веса, ширины шины и условий езды.

## 🇬🇧 About the project

**@BikeTPCbot** is a Telegram Mini App (a web app that opens inside Telegram) that calculates the recommended pressure for bicycle tires. You enter your setup, the app computes front and rear wheel pressure and displays the result in your preferred units.

The **v2.0 engine** is built on pure axle-load physics: instead of empirical per-discipline multipliers, pressure is derived from the actual weight distribution and tire geometry. Physical factors it models:

- **Total system mass** — rider, bike, luggage/backpack.
- **Axle load distribution** — front and rear wheel load separately.
- **Air chamber geometry** — tire torus volume from tire width, rim width and the effective tire width on the rim.
- **Contact patch area** — the relationship between load, pressure and the supported area.
- **Bike and suspension type** — MTB hardtail vs. full-suspension and the load redistribution that follows.
- **Tire/rim seating** — rim inflation toggle (tubed vs. tubeless seating) in Pro mode.

The output is a separate recommended pressure for the front and rear wheel, matched to a specific combination of weight, tire width and riding conditions.

---

## Vite template notes

### React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `tsrs` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
