# BỔ SUNG YÊU CẦU GIẢNG VIÊN — KIỂM THỬ CƠ SỞ DỮ LIỆU, ĐỒNG BỘ VÀ HIỆU NĂNG

**Nhóm 37 · Website quản lý đặt món tại quán ăn · 12/12/2026**

## 0. Cách phân biệt minh chứng với tuyên bố

- **ĐÃ CÓ MÃ NGUỒN** nghĩa là tồn tại công cụ/cơ chế, chưa chứng minh đã chạy PASS trên máy báo cáo.
- **CHẠY THẬT** phải có ngày giờ, lệnh, cấu hình, ảnh chụp/log và số liệu đầu ra thực tế.
- **CHƯA KIỂM CHỨNG** không ghi PASS, không tự tạo số liệu benchmark hoặc đồ thị.
- Báo cáo Word ban đầu: Chương 5 (kiểm thử và đo hiệu năng); slide ban đầu: 20–21 và 27–29.
- Không chạy npm run seed, docker compose down -v, FLUSHDB, DETACH DELETE trên dữ liệu demo cần giữ.

## 1. Cô yêu cầu những loại kiểm thử nào?

| Nhóm kiểm thử | Câu hỏi cần chứng minh | Kết quả/đầu ra cần có |
|---|---|---|
| Tính đúng đắn (correctness) | Dữ liệu và quy tắc nghiệp vụ có hợp lệ? | Đơn tổng tiền đúng snapshot, món có danh mục, một bàn chỉ có tối đa một phiên active, không thu trùng |
| Tính toàn vẹn (integrity) | Các liên kết và chỉ mục có bảo vệ dữ liệu? | MongoDB ObjectId references, unique/partial indexes, giá và số lượng hợp lệ |
| Đồng bộ liên CSDL (cross-store consistency) | Đặt một đơn khách đã đăng nhập thay đổi đúng cả ba CSDL? | MongoDB orders +1, Redis tổng điểm leaderboard tăng theo lượng món, Neo4j tổng count ORDERED tăng tương ứng |
| Đúng mô hình dữ liệu | Mỗi NoSQL có đặc điểm riêng? | Compass document; Redis HASH/STRING/ZSET/TTL; Neo4j node, relationship, Cypher |
| Hiệu năng (performance) | Thời gian phản hồi bao nhiêu theo cách đo nào? | min, mean, p50, p95, số lần, warmup, thời điểm đo, điều kiện máy, ảnh/json |
| Khả năng đồng thời và chống trùng | Hai thao tác trùng ảnh hưởng thanh toán/bàn thế nào? | HTTP 409/423, một biên nhận, không sinh hai active sessions |
| Bảo mật và phân quyền | Người không có quyền có đọc dữ liệu quản trị? | HTTP 403 cho customer/staff gọi endpoint admin, không công bố hash/token |
| Khả năng phục hồi | Tắt/mở Docker có còn dữ liệu? | Container restart + kiểm tra số lượng; KHÔNG xóa volume |

Các mục 'performance' và 'synchronization' là kiểm chứng khác nhau. Không xem một ảnh chứa ba logo cơ sở dữ liệu là bằng chứng đồng bộ.

## 2. Bốn nhóm dữ liệu, ba hệ quản trị

1. **Document nghiệp vụ (MongoDB)**: users, foods, categories, diningtables, promotions, inventoryitems.
2. **Giao dịch và chuỗi sự kiện (MongoDB)**: orders.items[], orders.statusHistory[], tablesessions.activity[], paymentreceipts, reservations.
3. **Key-value và TTL/xếp hạng (Redis)**: cart:user:* / cart:guest:* (HASH), menu:categories (STRING, TTL 300 giây), table:lock:* (NX EX 300), leaderboard:foods (ZSET).
4. **Đồ thị (Neo4j)**: Customer, Food, Category với ORDERED, REVIEWED, BELONGS_TO.

Bốn **loại dữ liệu** không phải bốn CSDL khác nhau.

## 3. Chuẩn bị chạy trên Windows — chỉ trên dữ liệu demo

Trước khi đo: Docker Desktop đang chạy; nhánh Git mới đã được pull; ở thư mục dự án chính:

~~~powershell
cd E:\Nhom37_QLQuanAn_NoSQL\NoSQL_WebQuanAn
docker compose up -d
docker compose ps
~~~

**Quan trọng do máy nhóm từng bị xung đột cổng:** MongoDB Docker hiện dùng cổng HOST **27018**, nhưng vẫn là **27017 bên trong container**. Nếu chạy Node từ Windows, đặt root .env như sau (giữ nguyên các cấu hình khác):

~~~dotenv
MONGO_URI=mongodb://127.0.0.1:27018/restaurant_nosql
REDIS_URL=redis://127.0.0.1:6379
NEO4J_URI=bolt://127.0.0.1:7687
~~~

Lệnh để xác nhận số liệu nguồn mà không sửa DB:

~~~powershell
docker port restaurant-mongodb 27017
docker exec restaurant-mongodb mongosh restaurant_nosql --quiet --eval "printjson({foods: db.foods.countDocuments({}), categories: db.categories.countDocuments({}), orders: db.orders.countDocuments({})})"
docker exec restaurant-redis redis-cli PING
~~~

## 4. Chạy kiểm tra tính đúng đắn + đồng bộ chỉ đọc

~~~powershell
npm run evidence:teacher
~~~

Nguồn: backend/src/data/teacher-evidence.js. Lệnh **chỉ đọc** cả ba hệ và in JSON:

- MongoDB: đếm collections, foods, categories, orders, receipts, sessions; tìm món sai danh mục/giá; kiểm tra tổng tiền dựa trên snapshot items; tìm trùng phiên active và receipt scope.
- Redis: PING, key types, TTL menu cache, số nhóm cart/lock/token, top món và điểm; kiểm tra member ZSET có Food tương ứng trong MongoDB.
- Neo4j: đếm node/edge theo loại; đối chiếu Food và Category theo MongoDB; đối chiếu tồn tại các cạnh ORDERED; tổng số lượng thuộc tính count trên quan hệ ORDERED.

**Đọc kết quả:** results.correctness là PASS/FAIL cho các quy tắc được kiểm tra; results.synchronization là NO_GRAPH_DRIFT_FOUND hoặc WARN khi tồn tại khác biệt giữa dữ liệu đồ thị và MongoDB. Các warning về menu cache TTL -2 chỉ có nghĩa cache chưa có hoặc đã hết hạn. Đối chiếu là ảnh chụp tại một thời điểm; nếu có request đang ghi đồng thời, nên chạy lại sau khi thao tác kết thúc.

**Giới hạn:** Không có distributed transaction giữa ba CSDL; đối chiếu một ảnh chụp không chứng minh hệ thống có hàng đợi khôi phục/saga hay đồng bộ nguyên tử.

## 5. Thử một đơn đặt món — chứng minh cả ba CSDL thực sự thay đổi

Chỉ chạy khi ứng dụng đã hoạt động và có tài khoản khách thử nghiệm; tốt nhất dùng môi trường demo yên tĩnh, không có người khác đặt đơn đồng thời.

**Trước khi đặt món**:

~~~powershell
New-Item -ItemType Directory -Force .\minhchung_nosql | Out-Null
npm run evidence:teacher | Set-Content -Encoding utf8 .\minhchung_nosql\before.json
~~~

Mở website tại http://localhost:5173; đăng nhập **khách hàng**, thêm ví dụ **một món số lượng 2** vào giỏ và **xác nhận tạo đơn**. Không cần chuyển khoản tiền thật; dùng đơn kiểm thử phù hợp. Chờ API trả thành công.

**Sau khi đặt món**:

~~~powershell
npm run evidence:teacher | Set-Content -Encoding utf8 .\minhchung_nosql\after.json
node .\scripts\teacher-compare.mjs .\minhchung_nosql\before.json .\minhchung_nosql\after.json 2
~~~

Kết quả PASS khi cả ba biến động đúng với **đơn vừa tạo có tổng số lượng hai**:

| Hệ CSDL | Chỉ số trước → sau | Kỳ vọng |
|---|---|---|
| MongoDB | mongodb.counts.orders | +1 |
| Redis | redis.leaderboard.totalScore | +2 |
| Neo4j | neo4j.orderedQuantityTotal | +2 |

Nếu kiểm tra FAIL: đọc chi tiết ba delta, xác nhận không có người khác đặt đơn cùng lúc, kiểm tra backend log, sau đó báo cáo sai lệch thay vì xóa dữ liệu hoặc sửa log. Tổng số quan hệ ORDERED **không nhất thiết** tăng vì cạnh có thể đã tồn tại và chỉ tăng r.count.

**Phép thử là kiểm tra đầu ra sau khi request hoàn tất, không chứng minh khả năng tự phục hồi khi một DB lỗi giữa giao dịch.**

## 6. Kiểm chứng hiệu năng theo hai cấp

### A. Đo riêng thao tác đọc từng CSDL (không ghi dữ liệu)

~~~powershell
$env:TEACHER_BENCH_RUNS="50"
npm run benchmark:engines
~~~

Nguồn backend/src/data/teacher-benchmark.js. Mỗi phép đo có 5 lần chạy làm nóng và 50 lần ghi thời gian, trả min, mean, p50, p95, max (mili-giây):

- MongoDB: đọc một Food theo isAvailable.
- Redis: ZREVRANGE top 10 leaderboard.
- Neo4j: truy vấn Food–BELONGS_TO–Category LIMIT 10.

**Không so sánh trực tiếp DB nào nhanh hơn bằng ba số liệu trên**, vì ba phép truy vấn có chi phí/kiểu dữ liệu khác nhau. Có thể dùng để minh họa độ trễ riêng tại môi trường thử nghiệm.

### B. Đo toàn trình một API có cache

Chạy backend ở terminal khác, sau đó:

~~~powershell
$env:BENCHMARK_REQUESTS="50"
node .\scripts\benchmark-nosql.mjs
~~~

Endpoint mặc định GET http://127.0.0.1:5000/api/categories. Script này đo HTTP end-to-end, bao gồm JS/network; nó **không cô lập riêng thời gian Redis/MongoDB** và không khẳng định 50 lần đầu là 50 lần cold cache.

Báo cáo Word/slide cũ có ghi giá trị từ một lần đo 30/11/2026. Khi nộp, giữ ngày đo, mẫu, điều kiện đo cũ; nếu đo mới khác nhau, trình bày thành hai lần đo riêng chứ không âm thầm thay số.

## 7. Bảng test case cần ghi trực tiếp trong báo cáo

| ID | Loại | Thao tác kiểm tra | Kỳ vọng | Minh chứng | Trạng thái |
|---|---|---|---|---|---|
| DB01 | Correctness MongoDB | Đếm foods và kiểm tra category, price | Không tham chiếu danh mục sai | evidence JSON + Compass | Chưa chạy tại máy |
| DB02 | Correctness MongoDB | Kiểm tra orders.items và tổng tiền | subtotal và total đúng snapshot | evidence JSON + Order | Chưa chạy tại máy |
| DB03 | Integrity MongoDB | Kiểm tra active session và receipt scope | Không trùng phiên/phiếu | evidence JSON | Chưa chạy tại máy |
| DB04 | Redis structure | Mở leaderboard:foods | ZSET member và score | RedisInsight | Có ảnh demo trước, cần ghi ngày |
| DB05 | Redis TTL | Chọn menu:categories hoặc cart:* | TTL dương khi tồn tại | RedisInsight + redis-cli | Chưa chụp TTL động mới |
| DB06 | Neo4j model | Đếm labels, relationship types | 3 labels / 3 quan hệ khi graph có dữ liệu | Neo4j Browser | Cần chụp mới |
| DB07 | Cross-DB sync | Tạo 1 đơn khách chứa 2 đơn vị món | orders +1; Redis score +2; Neo4j ORDERED quantity +2 | before/after + compare JSON | Chưa chạy tại máy |
| DB08 | Authorization | Khách gọi /api/nosql/overview | HTTP 403 | Network/HTTP log | Có automation, cần log mới |
| DB09 | Idempotency | Gửi lại lệnh trả tiền hoặc requestId | Không tạo biên nhận trùng | log test tích hợp + Compass | Cần log mới |
| DB10 | Performance engines | 50 lần truy vấn mỗi CSDL | Báo min/mean/p95 và điều kiện | JSON đầu ra script benchmark | Chưa chạy tại máy |
| DB11 | HTTP performance | 50 GET /api/categories | Báo min/mean/p95, phân biệt cold/warm | console JSON + mô tả phương pháp | Chưa chạy tại máy |
| DB12 | Recovery | Docker stop/up rồi đọc lại dữ liệu | Dữ liệu còn trong named volumes | ảnh trước/sau | Chưa chạy tại máy |

Tự ghi Ngày – Người kiểm thử – Kết quả thực tế – PASS/FAIL cho từng dòng sau khi thao tác. Không tự điền PASS chỉ vì script hoặc slide đã tồn tại.

## 8. Danh sách minh chứng cần chụp

- MC01: docker compose ps — ba DB ở trạng thái Up.
- MC02: MongoDB Compass — restaurant_nosql / foods có document.
- MC03: MongoDB Order — items[], price, quantity, subtotal, paymentStatus; ẩn dữ liệu riêng tư.
- MC04: RedisInsight — leaderboard:foods, ZSET, Member, Score, TTL.
- MC05: RedisInsight — một cart hoặc menu key với TTL dương; key có thể hết hạn, chụp ngay sau thao tác.
- MC06: Neo4j Browser — bảng đếm 3 labels và 3 relationship types.
- MC07: Neo4j Browser — Graph Food–Category và Customer–ORDERED–Food.
- MC08: JSON audit tính đúng đắn (trước).
- MC09: JSON audit và compare sau khi tạo đơn; PASS/FAIL của ba chỉ số.
- MC10: kết quả benchmark 50 lần/truy vấn, min/mean/p95.
- MC11: video quay live, KHÔNG chỉ trình chiếu các ảnh tĩnh.
- MC12: URL/commit GitHub Actions hoặc log test ở commit nộp.

Đưa những minh chứng này vào cuối Chương 5 hoặc Phụ lục B, kèm lệnh, thời điểm và cấu hình. Nếu không có ảnh kết quả thực tế, dùng nhãn **[CHƯA CHẠY / CẦN CHỤP]**.

## 9. Mã nguồn thực hiện

- MongoDB schema: backend/src/models/Food.js, Order.js, TableSession.js, PaymentReceipt.js.
- Redis: backend/src/services/cart.js, cache.js; routes/orders.js, routes/staff.js.
- Neo4j: backend/src/services/graph.js; routes/recommendations.js.
- Kết nối: backend/src/config/database.js.
- Kiểm tra: backend/src/data/teacher-evidence.js và teacher-benchmark.js.
- So sánh đồng bộ: scripts/teacher-compare.mjs.
- HTTP benchmark sẵn: scripts/benchmark-nosql.mjs.
- CI: .github/workflows/build.yml; test detail: docs/TEST_CASES.md.

**Không mở file .env chứa secret trước ống kính.**
