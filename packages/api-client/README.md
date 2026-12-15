# @msnhung/api-client

Client TypeScript cho API, sinh từ `docs/openapi.yaml`.

```bash
make api-client   # chạy lại sau mỗi lần sửa docs/openapi.yaml
```

```ts
import { createApiClient } from '@msnhung/api-client';
const api = createApiClient({ baseUrl: '/api' });
const { data, error } = await api.GET('/v1/exams/{id}', { params: { path: { id: 1 } } });
```
