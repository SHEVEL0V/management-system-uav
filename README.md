# AEROSYS — облік і ремонт БПЛА

Мобільна адаптивна стартова сторінка входу для системи обліку, технічного
обслуговування та ремонту безпілотників. Інтерфейс побудований на Next.js і
MUI, клієнтська автентифікація — на Firebase Auth, серверний доступ до Firestore
— на Firebase Admin SDK.

## Feature-first структура

`app/` містить Next.js сторінки та layout-и. Реалізація згрупована в
`features/<назва>/`: `components/` для UI, `server/actions.ts` для Server
Actions і серверних операцій, `types.ts` для контрактів домену. Зміни даних і
клієнтські запити до серверної логіки виконуються Server Actions; окремих
`app/api` маршрутів немає. Функції
розділені на `auth`, `dashboard`, `dictionaries`, `drones`, `inventory`,
`repairs`, `requests` і `users`; спільні компоненти й провайдери
знаходяться в `features/shared/`. Спільна Firebase Admin інфраструктура
залишається в `lib/firebase-admin.ts`.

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

Після входу браузер обмінює Firebase ID token на серверну сесію. Dashboard
перевіряє HttpOnly session cookie через Firebase Admin на сервері; клієнтська
перевірка Firebase Auth сама по собі не вважається захистом маршруту. Ролі
зберігаються у Firebase custom claim `role`: `admin`, `operator` або `viewer`.
Адміністратор за замовчуванням керує всіма розділами й користувачами. Оператор може працювати з
БПЛА, складом, ремонтами й заявками та переглядати довідники,
але не може керувати користувачами, налаштуваннями чи довідниками. Переглядач
має доступ лише для читання операційних розділів. У розділі «Користувачі»
адміністратор може обмежити доступ іншого користувача до окремих розділів
у межах його ролі. «Огляд» доступний усім, а керування користувачами —
адміністраторам. Вибір обмежує сторінки та серверні операції; дані довідників
і складу, потрібні дозволеним операціям, залишаються їм доступними. При зміні
ролі індивідуальні обмеження зберігаються в межах прав нової ролі. Нові акаунти
без ролі не мають доступу до dashboard. Щоб
призначити першого адміністратора, виконайте
`GOOGLE_CLOUD_PROJECT=<project-id> bun scripts/grant-admin.mjs <uid>` від
довіреного облікового запису з правом керувати Firebase Authentication. Скрипт
встановлює `role: "admin"` та відкликає поточні сесії. Після зміни ролі
користувач має увійти знову; це стосується і зміни доступу до розділів.
Сесія триває 12 годин або 24 години із «Запам’ятати
мене». У Firebase Console також увімкніть
**Authentication → Settings → User account management → Email enumeration
protection**. Форма відновлення пароля не розкриває, чи існує обліковий запис із
введеною адресою.

## Операційний облік

Довідники містять комплектуючі, моделі БПЛА, підрозділи та стеки для заявок.
БПЛА із серійними номерами приймаються через склад без автоматичного додавання
заводських комплектуючих. Склад підтримує
індивідуальний серійний облік або кількісний залишок, прийом, видачу підрозділу
та повернення. Камерне сканування штрихкодів працює у браузерах із підтримкою камери.
Сканер використовує `zxing-wasm` і підтримує камеру у мобільних Chrome/Safari.
Камера доступна лише через HTTPS (або локальний `localhost`). Також є
сканування штрихкоду з фото та ручне введення серійного номера.

Для кожного БПЛА зберігається історія ремонтів, робіт, установлення/зняття
комплектуючих і прошивок. Статуси обліку обладнання: «Бригада», «Закупівля» і «Волонтери». Операції з
майном зі статусами «Бригада» або «Закупівля» позначаються в історії як такі,
що потребують акта зміни якісного стану; документ окремо не генерується. Заявки підрозділів містять цільову модель і стек, дату, примітку та
статус; календар групує заплановані роботи за датами.

Операційні дані зберігаються у Firestore в колекціях `dictionaries`,
`inventoryAssets`, `stockBalances`, `unitStockBalances`, `stockMovements`,
`droneComponents`, `maintenanceEvents` і `requests`. Історичні записи в
`productionBatches` залишаються у Firestore.
Кожна Server Action перевіряє сесію, роль і вхідні дані перед доступом до
Firestore. Next.js перевіряє походження запитів Server Actions для захисту від
CSRF. Firestore Admin SDK обходить Firestore Security Rules, тому не надавайте
додаткові права service identity Cloud Run без потреби.

## Запуск

```bash
bun install
bun run dev
```

Відкрийте [http://localhost:3000](http://localhost:3000). Запустіть перевірки
командами `bun run lint` і `bun run build`.

## CI/CD у Cloud Run

`cloudbuild.yaml` запускає lint і production build через Dockerfile, публікує
образ з унікальним `$BUILD_ID` та розгортає його в Cloud Run. Для автоматичного
деплою налаштуйте GitHub trigger:

1. Увімкніть Cloud Build, Cloud Run та Artifact Registry APIs. Використовується
   Artifact Registry repository `cloud-run-source-deploy` у `europe-west1`.
2. У Google Cloud Console відкрийте **Cloud Build → Triggers**, під’єднайте
   GitHub repository `SHEVEL0V/Management-System-UAV` і створіть trigger для
   push у branch `^main$`, використовуючи конфігураційний файл
   `cloudbuild.yaml`.
3. У **Edit trigger → Substitution variables** задай змінні з
   Firebase Console → Project settings → Web app config:
   `_NEXT_PUBLIC_FIREBASE_API_KEY`, `_NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`,
   `_NEXT_PUBLIC_FIREBASE_PROJECT_ID` і `_NEXT_PUBLIC_FIREBASE_APP_ID`. Також
   задай `_IMAGE` (повний шлях до Artifact Registry
   image), `_SERVICE` (назва Cloud Run service) і `_REGION`.
   Cloud Build не читає локальний `.env.local`; ці публічні значення
   вбудовуються в клієнтський bundle під час build.
4. Service account тригера має право `roles/artifactregistry.writer`,
   `roles/run.admin` і `roles/iam.serviceAccountUser` для
   `aerosys-cloud-run@PROJECT_ID.iam.gserviceaccount.com`.

Cloud Build trigger substitutions мають збігатися з назвами у `cloudbuild.yaml`;
файл використовує Artifact Registry та регіон Cloud Run, задані в trigger, і
передає Cloud Run `GOOGLE_CLOUD_PROJECT` із проєкту збірки. Service identity
Cloud Run має мати `roles/datastore.user` для Firestore і Firebase Authentication
дозвіл на створення session cookies та перевірку користувача (наприклад,
`roles/firebaseauth.admin` або еквівалентний custom role із мінімальними
потрібними permissions). Не додавайте ключ service account до репозиторію чи
образу: Firebase Admin використовує Application Default Credentials від service
identity Cloud Run.
