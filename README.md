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

## Docker і Cloud Run

Docker-образ збирається з Next.js standalone output. Firebase web-конфігурація
передається як build args, бо `NEXT_PUBLIC_*` вбудовуються у клієнтський bundle.
Створіть Docker-репозиторій в Artifact Registry, а потім виконайте:

```bash
export PROJECT_ID="your-project-id"
export REGION="your-region"
export REPOSITORY="your-artifact-registry-repository"
IMAGE="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPOSITORY}/aerosys:latest"

gcloud auth configure-docker "${REGION}-docker.pkg.dev"
gcloud builds submit \
  --config=cloudbuild.yaml \
  --substitutions="_REGION=${REGION},_REPOSITORY=${REPOSITORY},_SERVICE=aerosys,_TAG=latest,_NEXT_PUBLIC_FIREBASE_API_KEY=your-firebase-api-key,_NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com,_NEXT_PUBLIC_FIREBASE_PROJECT_ID=${PROJECT_ID},_NEXT_PUBLIC_FIREBASE_APP_ID=your-firebase-app-id"

gcloud run deploy aerosys \
  --image "${IMAGE}" \
  --region "${REGION}" \
  --service-account "aerosys-cloud-run@${PROJECT_ID}.iam.gserviceaccount.com" \
  --set-env-vars "GOOGLE_CLOUD_PROJECT=${PROJECT_ID},FIRESTORE_DATABASE_ID=service-db" \
  --allow-unauthenticated
```

Для публікації образу потрібні Docker-репозиторій Artifact Registry і права на
завантаження образів. Service account Cloud Run має мати доступ до Firestore
(наприклад, `roles/datastore.user`). Не додавайте ключ service account до образу:
Firebase Admin використовує Application Default Credentials від service
identity Cloud Run.
