# AEROSYS — облік і ремонт БПЛА

Мобільна адаптивна стартова сторінка входу для системи обліку, технічного
обслуговування та ремонту безпілотників. Інтерфейс побудований на Next.js і
MUI, клієнтська автентифікація — на Firebase Auth, серверний доступ до Firestore
— на Firebase Admin SDK.

## Налаштування Firebase

1. Створіть Firebase-проєкт і вебзастосунок у Firebase Console.
2. Увімкніть **Authentication → Sign-in method → Email/Password**.
3. Створіть Firestore Database та налаштуйте правила доступу для
   автентифікованих користувачів.
4. Скопіюйте `.env.example` у `.env.local` і заповніть вебконфігурацію Firebase
   для клієнтського Firebase Auth.
5. Виконайте `gcloud auth application-default login`, щоб Firebase Admin міг
   використовувати ваш Google-акаунт, і вкажіть ID проєкту у
   `GOOGLE_CLOUD_PROJECT`. Вкажіть ID бази Firestore у
   `FIRESTORE_DATABASE_ID` (у цьому проєкті — `service-db`).

`NEXT_PUBLIC_FIREBASE_*` — це клієнтська конфігурація Firebase, а не секретні
ключі сервісного облікового запису. Firebase Admin бере credentials з локального
Application Default Credentials, налаштованого через gcloud; не додавайте
облікові дані до репозиторію. Firebase Admin SDK обходить Firestore Security
Rules: перевіряйте автентифікацію та права доступу на сервері перед операціями з
Firestore.

Функція `getAdminFirestore()` у `lib/firebase-admin.ts` ініціалізує Firebase Admin
через ADC один раз і повертає Firestore для бази з `FIRESTORE_DATABASE_ID`.
Модуль захищено від імпорту в клієнтський bundle.

## Запуск

```bash
bun install
bun run dev
```

Відкрийте [http://localhost:3000](http://localhost:3000). Запустіть перевірки
командами `bun run lint` і `bun run build`.
