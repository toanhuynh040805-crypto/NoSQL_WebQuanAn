# KỊCH BẢN QUAY VIDEO MINH CHỨNG BA CSDL NOSQL (7–9 PHÚT)

**Mục tiêu cô giao:** chỉ tập trung vào một chức năng thật có **MongoDB + Redis + Neo4j**, kèm kiểm thử tính đúng đắn, đồng bộ và kết quả đo hiệu năng. Không dùng một video chỉ mở ba giao diện độc lập.

## Chuẩn bị trước khi bấm quay

1. Chạy Docker Desktop và docker compose up -d trong đúng thư mục dự án.
2. Kiểm tra MongoDB Compass đúng **127.0.0.1:27018** (máy nhóm), RedisInsight http://localhost:5540 (container nosql-redis-web đã tạo), Neo4j Browser http://localhost:7474.
3. Chạy backend/frontend trong hai terminal riêng: npm run dev:backend, npm run dev:frontend.
4. Chuẩn bị đăng nhập tài khoản khách demo và admin; che mật khẩu, JWT, URL callback ngân hàng, dữ liệu cá nhân.
5. Mở sẵn PowerShell, MongoDB Compass, RedisInsight, Neo4j Browser, website, và một trình đọc JSON/VS Code.
6. Tạo thư mục minhchung_nosql, kiểm tra lượng món và đơn đang có. Video dùng một khách test đặt một đơn **một món với quantity=2**.
7. Trước khi quay chạy npm run evidence:teacher; không sửa dữ liệu bằng lệnh seed hay FLUSHDB.

## Timeline và lời dẫn

| Phút | Người nói | Cảnh cần quay | Lời nói ngắn |
|---|---|---|---|
| 0:00–0:40 | Toàn | Tên đề tài, docker compose ps, 3 containers | "Chúng em kiểm chứng một nghiệp vụ đặt món bằng ba mô hình NoSQL, chứ không chỉ giới thiệu ba logo." |
| 0:40–1:30 | Toàn | MongoDB Compass / foods, order hiện có | "MongoDB lưu dữ liệu document chính thức gồm món, giá và đơn hàng. Khi đặt món, giá được chụp lại vào items[]." |
| 1:30–2:10 | Tuấn | RedisInsight / Browse / leaderboard:foods + TTL | "Redis lưu bảng xếp hạng dạng ZSET và dữ liệu tạm có TTL. Chúng em sẽ kiểm tra điểm số thay đổi sau đơn hàng." |
| 2:10–2:50 | Tuấn | Neo4j Browser query BELONGS_TO và ORDERED trước thao tác | "Neo4j dùng node Customer–Food–Category, các quan hệ ORDERED, REVIEWED và BELONGS_TO." |
| 2:50–3:20 | Tuấn | PowerShell: chạy evidence:teacher ra before.json, mở JSON | "Trước thao tác, nhóm ghi lại số đơn, tổng điểm leaderboard và tổng số lượng ORDERED; đây là dữ liệu trước khi kiểm chứng đồng bộ." |
| 3:20–4:35 | Hiền | Website http://localhost:5173; khách đăng nhập, thêm 1 món x2, đặt đơn | "Một lần xác nhận đặt món sẽ ghi Order trong MongoDB, tăng điểm món trên Redis và tạo/cập nhật quan hệ ORDERED trên Neo4j." |
| 4:35–5:35 | Tuấn | Chạy evidence:teacher ra after.json, teacher-compare.mjs ..., zoom ba delta | "Chúng em đối chiếu: đơn MongoDB tăng 1, Redis tăng hai điểm và Neo4j cộng hai lần đặt. PASS hay FAIL thể hiện theo kết quả chạy thật." |
| 5:35–6:25 | Tuấn | Compass tìm Order mới, RedisInsight refresh ZSET, Neo4j Browser ORDERED graph | "Đây là minh chứng trực quan sau thao tác trên từng mô hình dữ liệu." |
| 6:25–7:35 | Hiền | Chạy npm run benchmark:engines và benchmark HTTP khi backend chạy; zoom mean/p95 | "Đây là phép đo độ trễ thực tế với số lượt và môi trường được khai báo. Ba thao tác DB khác nhau nên không dùng để tuyên bố hệ nào nhanh hơn." |
| 7:35–8:15 | Toàn | Bảng test case và bảng kết luận | "Nhóm phân biệt kiểm thử đúng đắn, đồng bộ, hiệu năng và giới hạn: chưa có distributed transaction hay bài đo tải sản xuất." |

## Lệnh dùng trước và sau khi đặt đơn

Trong PowerShell, chạy:

~~~powershell
cd E:\Nhom37_QLQuanAn_NoSQL\NoSQL_WebQuanAn
New-Item -ItemType Directory -Force .\minhchung_nosql | Out-Null
npm run evidence:teacher | Set-Content -Encoding utf8 .\minhchung_nosql\before.json
~~~

Sau khi khách đặt 1 món số lượng 2:

~~~powershell
npm run evidence:teacher | Set-Content -Encoding utf8 .\minhchung_nosql\after.json
node .\scripts\teacher-compare.mjs .\minhchung_nosql\before.json .\minhchung_nosql\after.json 2
npm run benchmark:engines
node .\scripts\benchmark-nosql.mjs
~~~

**Lưu ý:** Khi chưa chạy thực tế, không thể tuyên bố ba delta đều PASS. Cần giữ nguyên kết quả FAIL/WARN nếu phát hiện chênh lệch và giải thích trung thực.

## Cypher trình diễn

~~~cypher
MATCH p=(f:Food)-[:BELONGS_TO]->(c:Category) RETURN p LIMIT 20;
~~~

~~~cypher
MATCH p=(c:Customer)-[:ORDERED]->(f:Food) RETURN p LIMIT 20;
~~~

~~~cypher
MATCH ()-[r]->() RETURN type(r) AS Relation, count(r) AS Total;
~~~

## Checklist bản video nộp

- Một video hoàn chỉnh mp4 1080p (hoặc độ phân giải đủ đọc chữ), tiếng rõ, không tua quá nhanh lúc show kết quả.
- Phải thấy lần thao tác đặt món thực tế, **before và after** có giờ, ba giao diện và kết quả đo.
- Không đăng ảnh số tài khoản ngân hàng, mật khẩu, JWT hoặc email cá nhân thật.
- Tên gợi ý: Nhom37_NOSQL_KiemThu_3CSDL_2026.mp4.
- Không ghi benchmark không được đo; ảnh/slide cũ có thể dùng dẫn nhập nhưng không thay video thao tác thật.
- Phân công ba người nói: Toàn mở bài & kết luận; Tuấn ba CSDL & đối chiếu; Hiền thao tác website và hiệu năng.
