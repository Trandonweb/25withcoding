# WC칩 Firestore 규칙 작업 메모

> 2026-12-23 사용자가 제공한 Firebase Console의 실제 Firestore 규칙을 기준으로 WC칩 구매 권한을 수정하기 위한 지속 메모.

## 상태
- [ ] Firebase Console 실제 규칙에 WC칩 전용 권한 추가
- [ ] 학생 계정 구매 테스트
- [ ] 관리자 지급/차감, 주문 처리, 거절 환불, 알림 테스트
- [ ] 테스트 결과 기록

아직 Firebase Console 규칙을 수정하거나 테스트하지 않았다. 이 문서는 작업을 잊지 않기 위한 메모다.

## 절대 지킬 조건
1. 플랫폼은 Firebase Authentication + Firestore + GitHub만 사용한다.
2. Render, Cloudflare, Cloud Functions, 별도 서버를 도입하지 않는다.
3. GitHub의 `firestore.rules`와 Firebase Console에 실제 게시된 규칙은 서로 다를 수 있다. GitHub 파일을 운영 규칙이라고 가정하지 않는다.
4. 사용자가 2026-12-23에 제공한 전체 규칙이 기준본이다. USERS 및 CHAT 권한과 비-WCP 정책을 보존하고 WC칩 권한만 필요한 만큼 추가한다.
5. Firestore의 겹치는 match 허용 조건은 OR로 적용된다. 공통 규칙이 WC칩 전용 제한을 우회 허용하지 않는지 확인한다.
6. 실제 적용과 테스트를 하지 않았다면 완료했다고 말하지 않는다.

## 기준 운영 규칙 구조
사용자가 제공한 규칙에는 signedIn(), isOwnStudent(studentId), isAdmin(), 역할 확인(getUserRole/isPresident/isVice/isCommitteeChair), canUpdateUser(), users/{studentId}, chat/{roomId}(messages/members/files/chunks), 마지막 공통 규칙이 포함된다.

기준본의 공통 규칙은 다음과 같다.

```javascript
match /{collection}/{document=**} {
  allow read, write:
    if signedIn()
    && (
      collection != 'users'
      || isPresident()
    );
}
```

WC칩 전용 규칙을 제한적으로 적용하려면 이 공통 규칙에서 wcp_products, wcp_orders, wcp_history, wcp_notifications를 제외해야 한다. 단, 기존 정책을 보존하는 범위에서만 변경한다.

## 현재 WCP 프론트엔드 확인 결과
검토 파일: [wcp/index.html](../wcp/index.html)  
확인한 GitHub blob SHA: `1c1697f30aa67917493f90f8a8fd85b594c3a5af`

### 컬렉션 및 필드
- `users/{studentId}`: 잔액 `wcp`; 사용자 이름 `name`; 역할 `role`.
- `wcp_products/{productId}`: `name`, `description`, `price`, `active`, `stock`. stock=null이면 무제한 재고.
- `wcp_orders/{orderId}`: `studentId`, `studentName`, `productId`, `productName`, `quantity`, `unitPrice`, `total`, `status`, `createdAt`, `updatedAt`; 생성 시 status=pending, quantity=1. 관리자 상태는 processing/completed/rejected이며 처리 시 processedBy/updatedAt 갱신.
- `wcp_history` 구매 기록: `studentId`, `type:"spend"`, `amount`, `reason`, `orderId`, `balanceAfter`, `createdAt`.
- 지급/차감 기록: `studentId`, `type:"earn"|"deduct"`, `amount`, `reason`, `actorStudentId`, `balanceAfter`, `createdAt`.
- 환불 기록: `studentId`, `type:"refund"`, `amount`, `reason`, `actorStudentId`, `orderId`, `balanceAfter`, `createdAt`.
- 관리자 구매 알림: `wcp_notifications` 문서에 `audience:"admins"`, `title`, `message`, `studentId`, `orderId`, `read`, `createdAt`.
- 회원 알림: `recipientId`, `title`, `message`, `read`, `createdAt`; 선택적으로 `orderId`, `fromStudentId`, `readAt`.

### 구매 트랜잭션
1. 본인 users 문서와 상품 문서를 읽는다.
2. 상품 active=true, price가 양의 안전한 정수, 잔액 충분, 재고 충분 여부를 검사한다.
3. 한정 재고면 stock을 1 감소한다. stock=null인 무제한 상품은 상품 문서를 수정하지 않는다.
4. 본인 users.wcp에서 price를 차감한다.
5. pending 주문, spend 기록, audience=admins 알림을 생성한다.

### 주문 거절/환불
관리자 트랜잭션이 주문 상태를 변경하고, 회원 users.wcp에 total을 환불하며, 한정 재고면 stock을 quantity만큼 복구한다. refund history를 생성하고 회원 알림은 recipientId로 생성한다.

## 규칙 호환성 주의사항
- 회원 알림 조회는 `recipientId == session.studentId`를 사용한다. studentId만을 기준으로 알림 읽기 규칙을 만들면 안 된다.
- 관리자 알림 조회는 `audience == "admins"`를 사용한다.
- WCP 프론트엔드 관리자 역할은 admin, president, vice, committee_chair다.
- 관리자의 지급/차감은 users.wcp 수정 + earn/deduct history + recipientId 알림을 한 트랜잭션으로 처리한다.
- 학생 구매만 허용하고 earn/deduct 기록 생성을 막는 식으로 규칙을 작성하면 관리자 지급/차감이 깨진다.
- 무제한 재고 상품 구매 시 wcp_products 업데이트를 요구하면 안 된다.
- 주문의 studentId, total, unitPrice, productId 및 상품 가격과 잔액 차감의 상호 일치성을 검증할 수 있는지 검토한다. 클라이언트 코드의 검사만으로 보안을 보장한다고 가정하지 않는다.

## 적용 전후 체크리스트
- [ ] 학생은 자기 계정 구매만 가능
- [ ] 학생은 본인 WC칩 잔액을 임의로 증가시키거나 다른 users 필드를 수정할 수 없음
- [ ] 학생은 타인의 주문/기록/알림을 읽거나 수정할 수 없음
- [ ] 주문 가격·총액·상품 가격·잔액 차감의 일치성 검증
- [ ] 관리자는 상품 관리, 지급/차감, 주문 처리, 환불을 수행 가능
- [ ] 거절 환불 시 잔액·재고·환불 기록이 함께 처리됨
- [ ] 본인 알림 및 관리자 알림 읽음 처리 가능
- [ ] 기존 users/chat 권한 및 비-WCP 컬렉션 정책 보존
- [ ] 실제 학생 계정과 관리자 계정으로 테스트 완료

## 진행 순서
1. 이 메모와 현재 wcp/index.html을 먼저 읽는다.
2. 사용자가 제공한 Firebase Console 규칙을 기준으로 전체 규칙을 수정한다.
3. 실제 프론트엔드 필드명과 트랜잭션을 대조하고 추측하지 않는다.
4. Firebase Console에 적용한다.
5. 학생 구매, 관리자 지급/차감, 주문 승인/완료/거절·환불, 알림 읽음을 실제 테스트한다.
6. 이 문서의 상태와 체크리스트를 갱신한다.

**중요:** 이 문서는 Firebase Console 규칙의 대체물이 아니다. 실제 운영 규칙의 기준은 사용자가 제공한 Firebase Console 규칙이며, GitHub의 firestore.rules는 별도 파일이다.
