# Nestar — boshlang'ich tizim dizayni (blueprint)

Bu hujjat `nestar` loyxasining `8a37706` commitgacha bo'lgan holatini tasvirlaydi. Maqsad: keyingi loyxani shu arxitektura asosida, shu qoidalar bilan qurish.

---

## 1. Texnologiyalar

| Qatlam | Tanlov |
|---|---|
| Framework | NestJS 10 (CommonJS, TypeScript 5) |
| API | GraphQL, code-first (`@nestjs/graphql` + Apollo Server 4, `autoSchemaFile: true`, playground yoqilgan) |
| Ma'lumotlar bazasi | MongoDB + Mongoose 8 (`@nestjs/mongoose`) |
| Auth | JWT (`@nestjs/jwt`, 30 kun), parol `bcryptjs` |
| Validatsiya | `class-validator` + global `ValidationPipe` |
| Fayl yuklash | `graphql-upload` 13, lokal `./uploads/<target>/<uuid>.<ext>`, `/uploads` statik |
| Konfiguratsiya | `@nestjs/config` (`.env`) |
| Rejalashtirilgan | `@nestjs/schedule`, `@nestjs/websockets` (socket.io / ws) — hali ishlatilmagan |
| Format / lint | Prettier (tab, singleQuote, printWidth 120), oxlint |

## 2. Monorepo tuzilishi

`nest-cli.json` → `monorepo: true`, ikki ilova:

```
apps/
  nestar-api/     # asosiy GraphQL API (PORT_API, default 3007)
  nestar-batch/   # fon ishlari uchun alohida server (PORT_BATCH, default 3008) — hozircha skelet
```

`nestar-batch` keyinchalik cron ishlari uchun (masalan, rank hisoblash, top agentlar) — API bilan bir xil bazani ishlatadi, lekin alohida process bo'lib ishga tushadi (`npm run start:dev:batch`).

## 3. API ilovasi papkalari

```
apps/nestar-api/src/
  main.ts                 # bootstrap: ValidationPipe, LoggingInterceptor, CORS, graphqlUpload, /uploads
  app.module.ts           # ConfigModule, GraphQLModule (formatError), ComponentsModule, DatabaseModule
  app.resolver.ts         # sayHello / greet — health uchun
  database/
    database.module.ts    # MongooseModule.forRootAsync (NODE_ENV → MONGO_PROD | MONGO_DEV)
  components/             # domen modullari (har biri: module + resolver + service)
    components.module.ts  # barcha domen modullarini yig'adi
    auth/                 # AuthService, guardlar, dekoratorlar (resolversiz)
    member/  property/  view/
    like/  comment/  follow/  board-article/   # hozircha bo'sh modullar
  schemas/                # Mongoose schemalar (*.model.ts), default export
  libs/
    config.ts             # sort ro'yxatlari, mime turlari, uuid fayl nomi, shapeIntoMongoObjectId
    dto/<domen>/          # GraphQL turlari: <x>.ts (ObjectType), <x>.input.ts, <x>.update.ts
    enums/<domen>.enum.ts # enumlar + registerEnumType; common.enum.ts → Message, Direction
    interceptor/          # LoggingInterceptor
    types/common.ts       # T (any-object), StatisticsModifier
```

**Qoida:** har bir domen = `components/<domen>/` (module, resolver, service) + `schemas/<Domen>.model.ts` + `libs/dto/<domen>/` + `libs/enums/<domen>.enum.ts`.

## 4. So'rov oqimi

```
Client ──HTTP POST /graphql──► Express
   └─ graphqlUploadExpress (multipart)
   └─ Guard (AuthGuard | RolesGuard | WithoutGuard)
         token → AuthService.verifyToken → req.body.authMember
   └─ ValidationPipe (class-validator, @Args input)
   └─ LoggingInterceptor (REQUEST / RESPONSE + ms)
   └─ Resolver  →  @AuthMember('_id') bilan foydalanuvchini oladi
   └─ Service   →  Mongoose Model  →  MongoDB
   └─ xato bo'lsa → GraphQLModule.formatError → { code, message }
```

## 5. Autentifikatsiya va avtorizatsiya

- **Token:** `AuthService.createToken(member)` — member hujjatining barcha maydonlari (parolsiz) payloadga yoziladi. `verifyToken` `_id` ni `ObjectId` ga qaytaradi.
- **Uch guard** (faqat `graphql` kontekstida ishlaydi):
  | Guard | Token yo'q | Token noto'g'ri | Natija |
  |---|---|---|---|
  | `AuthGuard` | 400 | 401 | `authMember` majburiy |
  | `RolesGuard` + `@Roles(...)` | 400 | 403 | rol tekshiriladi |
  | `WithoutGuard` | o'tadi (`null`) | o'tadi (`null`) | ixtiyoriy login (masalan, view hisoblash uchun) |
- **`@AuthMember(key?)`** param dekoratori `req.body.authMember` dan butun obyekt yoki bitta maydonni beradi.
- **Rollar:** `MemberType.USER | AGENT | ADMIN`. Admin endpointlari nomi `...ByAdmin` bilan tugaydi.

## 6. Ma'lumotlar modeli (MongoDB kolleksiyalari)

| Kolleksiya | Asosiy maydonlar | Indekslar |
|---|---|---|
| `members` | type, status, authType, phone, nick, password (`select:false`), image, address, desc + hisoblagichlar (properties, articles, followers, followings, points, likes, views, comments, rank, warnings, blocks), deletedAt | phone unique, nick unique |
| `properties` | type, status, location, address, title, price, square, beds, rooms, images[], desc, barter, rent, memberId, soldAt, deletedAt, constructedAt + views/likes/comments/rank | (type, location, title, price) unique |
| `boardArticles` | category, status, title, content, image, memberId + likes/views/comments | — |
| `comments` | status, group, content, commentRefId, memberId | — |
| `likes` | likeGroup, likeRefId, memberId | (memberId, likeRefId) unique |
| `views` | viewGroup, viewRefId, memberId | (memberId, viewRefId) unique |
| `follows` | followingId, followerId | (followingId, followerId) unique |
| `notifications` | type, status, group, title, desc, authorId, receiverId, propertyId?, articleId? | — |
| `notices` | category, status, title, content, memberId | — |

Barcha schemalarda `timestamps: true` va aniq `collection` nomi.

### Asosiy dizayn patternlari

1. **Polimorf havola (`group` + `refId`).** `views`, `likes`, `comments`, `notifications` bitta kolleksiyada turli obyektlarga (MEMBER / PROPERTY / ARTICLE) bog'lanadi: `xxxGroup` enum + `xxxRefId`.
2. **Denormalizatsiya qilingan hisoblagichlar.** `memberViews`, `propertyLikes` va h.k. har safar `count` qilinmaydi — `$inc` bilan yangilanadi. Umumiy yordamchi: `MemberService.memberStatsEditor({ _id, targetKey, modifier })`.
3. **Takrorlanmas harakat = unique indeks.** View/like/follow bir marta yoziladi; `ViewService.recordView` yangi yozuv bo'lsa qaytaradi, shunda hisoblagich oshiriladi.
4. **Soft delete.** O'chirish = `status: DELETE` (+ `deletedAt`); so'rovlar statusga qarab filtrlaydi.
5. **Status enumlari** har bir obyekt uchun: `ACTIVE / BLOCK / DELETE`, `HOLD / ACTIVE / SOLD / DELETE` va h.k.

## 7. API konventsiyalari

- **Nomlash:** `signup`, `login`, `getX`, `getXs` / `getAgents`, `createX`, `updateX`, `getAllXsByAdmin`, `updateXByAdmin`, `imageUploader`, `imagesUploader`.
- **Ro'yxat so'rovi (Inquiry):**
  ```graphql
  input AgentsInquiry { page: Int!, limit: Int!, sort: String, direction: Direction, search: AISearch! }
  ```
  `sort` faqat `libs/config.ts` dagi ro'yxatdan (`@IsIn`). `Direction` = `ASC 1 / DESC -1`.
- **Ro'yxat javobi:** `{ list: [X], metaCounter: [{ total }] }` — bitta aggregation bilan:
  ```ts
  [{ $match }, { $sort }, { $facet: { list: [{ $skip }, { $limit }], metaCounter: [{ $count: 'total' }] } }]
  ```
- **Xatolar:** matnlar faqat `Message` enumidan; GraphQL javobi `{ code, message }` ko'rinishiga keltiriladi.
- **DTO:** `@ObjectType` (javob), `@InputType` (`*Input` — yaratish, `*Update` — tahrirlash, `*Inquiry` — ro'yxat). Sir maydonlar (`memberPassword`) `@Field` siz.
- **Rasm yuklash:** `target` papkasi (`member`, `property`...) + uuid nom; ruxsat: png/jpg/jpeg; max 150MB, 10 ta fayl.

## 8. Hozirgi holat (bajarilgan ishlar)

| Modul | Holat |
|---|---|
| Member | signup, login, updateMember, getMember (+view), getAgents, checkAuth / checkAuthRoles, getAllMembersByAdmin, updateMemberByAdmin, image(s)Uploader — **tayyor** |
| Property | createProperty (faqat AGENT, memberProperties +1) — **boshlangan** |
| View | recordView — **tayyor** (servis, resolversiz) |
| Like, Comment, Follow, BoardArticle, Notice, Notification | schema bor, modul bo'sh |
| Batch | skelet |
| Testlar | faqat default namunalar |

## 9. Keyingi loyxaga ko'chirishdan oldin tuzatiladigan narsalar

Bu kamchiliklarni yangi loyxaga **ko'chirmaslik** kerak:

1. **Rolni o'zi tanlash (xavfsizlik).** `MemberInput.memberType` va `MemberUpdate.memberType/memberStatus` oddiy foydalanuvchiga ochiq — `signup` yoki `updateMember` orqali kimdir o'zini `ADMIN` qila oladi. Foydalanuvchi va admin uchun alohida DTO bo'lishi kerak (signupda faqat USER/AGENT).
2. **`updateMember` parolni hash qilmaydi** — `memberPassword` kelsa xom holda saqlanadi.
3. **Fayl yo'li (path traversal).** `target` tekshirilmaydi (`../` mumkin). Ruxsat etilgan ro'yxat (`['member','property','article']`) bilan cheklash, `uploads/<target>` papkasini oldindan yaratish.
4. **Regex injection.** `new RegExp(text, 'i')` — foydalanuvchi matnini escape qilish kerak.
5. **Login xatolari 500 qaytaradi** (`InternalServerErrorException`) — 401/400 bo'lishi kerak; "nick yo'q" va "parol noto'g'ri" xabarlarini bitta qilish yaxshiroq.
6. **JWT payloadda butun member** — faqat `_id`, `memberNick`, `memberType` yetarli; aks holda eski ma'lumot token ichida 30 kun yashaydi.
7. **Guardlar graphql bo'lmagan kontekstda `undefined` qaytaradi** — aniq `false`/xato qaytarish.
8. `LikeSchema.likeGroup` `ViewGroup` enumini ishlatadi — `LikeGroup` bo'lishi kerak.
9. `createProperty` da `try/catch` stat yangilashni ham yutadi; `getAgents` bo'sh ro'yxatda xato tashlaydi (bo'sh `list` qaytarish to'g'riroq).
10. `console.log` lar → Nest `Logger`.
11. Nest 10 eski — yangi loyxada joriy NestJS versiyasidan boshlash va `AGENTS.md` dagi first-party paketlarni (throttler, config validatsiya va h.k.) ko'rib chiqish.

## 10. Yangi loyxa uchun shablon (qadamlar)

1. `nest new <name>` → `nest generate app <name>-batch` (monorepo).
2. `.prettierrc`, `.oxlintrc.json`, `tsconfig` ni ko'chirish; `.env`: `PORT_API`, `PORT_BATCH`, `MONGO_DEV`, `MONGO_PROD`, `SECRET_TOKEN`.
3. `main.ts`, `app.module.ts` (GraphQL + formatError), `database/database.module.ts` ni ko'chirish.
4. `libs/` (config, types, interceptor, `common.enum.ts`) va `components/auth/` ni ko'chirish (9-bo'limdagi tuzatishlar bilan).
5. `Member` domenini birinchi qurish (signup/login/token) — boshqa hamma narsa unga bog'liq.
6. Asosiy obyekt (bu yerda `Property`) → keyin umumiy ijtimoiy qatlam: `view`, `like`, `comment`, `follow` (`group + refId` pattern), so'ngra `notification`, `notice`, `board-article`.
7. Batch: rank/statistika cron ishlari.
