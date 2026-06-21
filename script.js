/**
 * 과제매니저 - script.js
 * 대학생 과제 관리 및 제출 알림 기능을 위한 프론트엔드 비즈니스 로직
 */

// ==========================================
// 1. 애플리케이션 상태 (State) 및 상수 정의
// ==========================================

let userNickname = "";
let assignments = [];

// 제출 방식 및 진행 상태 매핑 사전 (한글 출력용)
const SUBMIT_METHODS = {
  email: "이메일 제출",
  lms: "LMS 제출",
  print: "출력물 제출",
  etc: "기타"
};

const STATUS_MAP = {
  todo: "시작 전",
  in_progress: "진행 중",
  draft: "초안 완료",
  done: "제출 완료"
};

// ==========================================
// 2. 초기화 및 이벤트 리스너 등록
// ==========================================

document.addEventListener("DOMContentLoaded", () => {
  initApp();
  
  // ESC 키 누르면 열려있는 모달 닫기
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeAssignmentModal();
      closeDetailModal();
    }
  });
});

/**
 * 앱 초기 설정 확인 (로그인 여부, 로컬스토리지 데이터 로드)
 */
function initApp() {
  const savedUser = localStorage.getItem("taskManager_user");
  const savedAssignments = localStorage.getItem("taskManager_assignments");

  if (savedUser) {
    userNickname = savedUser;
    document.getElementById("user-display-name").textContent = userNickname;
    document.getElementById("login-overlay").classList.add("hidden");
    document.getElementById("app-container").classList.remove("hidden");
  } else {
    // 로그인 안 되어 있으면 오버레이 표시
    document.getElementById("login-overlay").classList.remove("hidden");
    document.getElementById("app-container").classList.add("hidden");
  }

  if (savedAssignments) {
    assignments = JSON.parse(savedAssignments);
  } else {
    // 최초 접속 시 더미 데이터 등록하여 사용자 편의성 극대화
    assignments = getDummyAssignments();
    saveData();
  }

  // 폼 마감일의 기본값을 오늘 날짜로 세팅
  setDefaultFormDate();
  
  // 화면 렌더링
  renderApp();
}

/**
 * 로그인 처리 함수
 */
function handleLogin() {
  const nicknameInput = document.getElementById("nickname-input");
  const nickname = nicknameInput.value.trim();

  if (nickname.length < 2) {
    alert("닉네임은 2자 이상 입력해주세요.");
    return;
  }

  userNickname = nickname;
  localStorage.setItem("taskManager_user", nickname);
  document.getElementById("user-display-name").textContent = nickname;

  // UI 전환
  document.getElementById("login-overlay").classList.add("hidden");
  document.getElementById("app-container").classList.remove("hidden");

  renderApp();
}

/**
 * 로그아웃 처리 함수
 */
function handleLogout() {
  if (confirm("로그아웃 하시겠습니까? 과제 데이터는 브라우저에 유지됩니다.")) {
    localStorage.removeItem("taskManager_user");
    userNickname = "";
    document.getElementById("login-overlay").classList.remove("hidden");
    document.getElementById("app-container").classList.add("hidden");
    document.getElementById("nickname-input").value = "";
  }
}

/**
 * 로컬스토리지에 과제 데이터 저장
 */
function saveData() {
  localStorage.setItem("taskManager_assignments", JSON.stringify(assignments));
}

/**
 * 마감일 인풋 기본값을 오늘로 설정
 */
function setDefaultFormDate() {
  const today = new Date().toISOString().split("T")[0];
  document.getElementById("form-due-date").value = today;
  document.getElementById("form-due-time").value = "23:59";
}

// ==========================================
// 3. 마감일 D-Day 및 날짜 연산 함수
// ==========================================

/**
 * 과제 마감 시간과 현재 시간을 비교하여 D-Day 객체 반환
 */
function calculateDDay(dueDateStr, dueTimeStr) {
  const deadline = new Date(`${dueDateStr}T${dueTimeStr || '23:59'}:00`);
  const now = new Date();

  // 날짜 계산을 위해 시간 정보를 제거한 순수 일자 계산기 정의
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const targetDate = new Date(dueDateStr);
  targetDate.setHours(0, 0, 0, 0);

  const diffMs = targetDate - todayStart;
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

  if (deadline < now) {
    return { text: "지남", class: "overdue", isUrgent: true, days: -1 };
  } else if (diffDays === 0) {
    return { text: "D-DAY", class: "d-day", isUrgent: true, days: 0 };
  } else if (diffDays === 1) {
    return { text: "D-1", class: "d-1", isUrgent: true, days: 1 };
  } else if (diffDays <= 3) {
    return { text: `D-${diffDays}`, class: "d-3", isUrgent: true, days: diffDays };
  } else {
    return { text: `D-${diffDays}`, class: "d-normal", isUrgent: false, days: diffDays };
  }
}

// ==========================================
// 4. 화면 렌더링 코어 로직
// ==========================================

/**
 * 대시보드 알림 및 과제 목록을 일괄 렌더링
 */
function renderApp() {
  renderNotifications();
  renderAssignments();
}

/**
 * 마감 임박 알림 영역 렌더링 (오늘, 1일 이내, 3일 이내)
 * 단, 제출 완료(done) 상태인 과제는 알림에서 제외하여 사용자 피로도를 줄임
 */
function renderNotifications() {
  const listToday = document.getElementById("list-today");
  const listTomorrow = document.getElementById("list-tomorrow");
  const listThreeDays = document.getElementById("list-three-days");

  // 목록 초기화
  listToday.innerHTML = "";
  listTomorrow.innerHTML = "";
  listThreeDays.innerHTML = "";

  let countToday = 0;
  let countTomorrow = 0;
  let countThreeDays = 0;

  // 마감 임박 과제 추출 (제출 완료되지 않은 것들)
  const activeAssignments = assignments.filter(item => item.status !== "done");

  activeAssignments.forEach(item => {
    const dday = calculateDDay(item.dueDate, item.dueTime);
    
    // 알림 리스트 아이템 템플릿 생성
    const li = document.createElement("li");
    li.className = "alarm-item";
    li.onclick = () => openDetailModal(item.id);
    li.innerHTML = `
      <span class="alarm-item-title" title="${item.title}">[${item.subject}] ${item.title}</span>
      <span class="alarm-item-time">${item.dueDate} ${item.dueTime}</span>
    `;

    // 날짜 기준 분류
    // D-DAY 또는 연체(지남)인 경우 오늘 마감에 노출하여 경각심 부여
    if (dday.days <= 0) {
      listToday.appendChild(li);
      countToday++;
    } else if (dday.days === 1) {
      listTomorrow.appendChild(li);
      countTomorrow++;
    } else if (dday.days <= 3) {
      listThreeDays.appendChild(li);
      countThreeDays++;
    }
  });

  // 카운트 뱃지 업데이트
  document.getElementById("count-today").textContent = countToday;
  document.getElementById("count-tomorrow").textContent = countTomorrow;
  document.getElementById("count-three-days").textContent = countThreeDays;

  // 빈 리스트일 때 안내 메시지 추가
  if (countToday === 0) {
    listToday.innerHTML = `<li class="empty-alarm-item">오늘 마감인 과제가 없습니다. 🎉</li>`;
  }
  if (countTomorrow === 0) {
    listTomorrow.innerHTML = `<li class="empty-alarm-item">1일 이내 마감인 과제가 없습니다.</li>`;
  }
  if (countThreeDays === 0) {
    listThreeDays.innerHTML = `<li class="empty-alarm-item">3일 이내 마감인 과제가 없습니다.</li>`;
  }
}

/**
 * 필터 및 검색어를 적용하여 메인 과제 카드 리스트 렌더링
 * 기본 정렬: 마감시간 임박 순
 */
function renderAssignments() {
  const gridContainer = document.getElementById("assignments-grid-container");
  const emptyState = document.getElementById("empty-state");
  const searchInput = document.getElementById("search-input").value.toLowerCase().trim();
  const filterStatus = document.getElementById("filter-status").value;
  const filterSubmit = document.getElementById("filter-submit").value;

  gridContainer.innerHTML = "";

  // 1. 복사 후 마감 시간 기준 정렬 (날짜 + 시간 병합 정렬)
  let filtered = [...assignments].sort((a, b) => {
    const dateA = new Date(`${a.dueDate}T${a.dueTime || '23:59'}:00`);
    const dateB = new Date(`${b.dueDate}T${b.dueTime || '23:59'}:00`);
    return dateA - dateB;
  });

  // 2. 검색 필터 적용 (수업명 또는 과제 제목)
  if (searchInput) {
    filtered = filtered.filter(item => 
      item.subject.toLowerCase().includes(searchInput) || 
      item.title.toLowerCase().includes(searchInput)
    );
  }

  // 3. 진행 상태 필터 적용
  if (filterStatus !== "all") {
    filtered = filtered.filter(item => item.status === filterStatus);
  }

  // 4. 제출 방식 필터 적용
  if (filterSubmit !== "all") {
    filtered = filtered.filter(item => item.submitMethod === filterSubmit);
  }

  // 총 개수 반영
  document.getElementById("total-assignment-count").textContent = filtered.length;

  if (filtered.length === 0) {
    emptyState.classList.remove("hidden");
    gridContainer.classList.add("hidden");
    return;
  }

  emptyState.classList.add("hidden");
  gridContainer.classList.remove("hidden");

  // 카드 동적 생성
  filtered.forEach(item => {
    const dday = calculateDDay(item.dueDate, item.dueTime);
    
    // 마감 기한이 당일/연체 등 급할 때 카드 타이틀 옆에 느낌표 아이콘 표시
    const urgentClass = dday.isUrgent && item.status !== "done" ? "urgent" : "";
    
    const card = document.createElement("div");
    card.className = `assignment-card`;
    
    card.innerHTML = `
      <div class="card-header-area">
        <span class="card-subject" title="${item.subject}">${item.subject}</span>
        <span class="alarm-badge ${item.status === 'done' ? 'status-done' : dday.class}">
          ${item.status === 'done' ? '완료' : dday.text}
        </span>
      </div>
      <div class="card-body-area" onclick="openDetailModal(${item.id})">
        <h3 class="card-title">${item.title}</h3>
        <div class="card-due-date ${urgentClass}">
          <i class="fa-regular fa-calendar-check"></i> ${item.dueDate} ${item.dueTime}
        </div>
        <div class="card-submit-badge">
          <i class="fa-solid fa-paper-plane"></i> ${SUBMIT_METHODS[item.submitMethod]}
        </div>
      </div>
      <div class="card-footer-area">
        <!-- 카드 하단 진행상황 빠른 변경 드롭다운 -->
        <div class="card-status-wrapper select-wrapper">
          <select class="status-${item.status}" onchange="handleCardStatusChange(${item.id}, this.value)" title="진행 상태 변경">
            <option value="todo" ${item.status === 'todo' ? 'selected' : ''}>시작 전</option>
            <option value="in_progress" ${item.status === 'in_progress' ? 'selected' : ''}>진행 중</option>
            <option value="draft" ${item.status === 'draft' ? 'selected' : ''}>초안 완료</option>
            <option value="done" ${item.status === 'done' ? 'selected' : ''}>제출 완료</option>
          </select>
        </div>
        <button onclick="openEditModal(${item.id})" class="btn btn-secondary btn-sm" title="과제 수정">
          <i class="fa-regular fa-pen-to-square"></i> 수정
        </button>
      </div>
    `;
    
    gridContainer.appendChild(card);
  });
}

/**
 * 검색 및 필터 요소 변경 시 실행되는 트리거 함수
 */
function handleFilterChange() {
  renderAssignments();
}

// ==========================================
// 5. 과제 CRUD 처리 로직
// ==========================================

/**
 * 과제 등록 모달 열기
 */
function openAddModal() {
  document.getElementById("modal-title").textContent = "과제 등록";
  document.getElementById("btn-save-submit").textContent = "저장하기";
  document.getElementById("modal-assignment-id").value = "";
  
  // 폼 필드 초기화
  document.getElementById("form-subject").value = "";
  document.getElementById("form-title").value = "";
  setDefaultFormDate();
  document.getElementById("form-submit-method").value = "lms";
  document.getElementById("form-status").value = "todo";
  document.getElementById("form-description").value = "";
  document.getElementById("form-volume").value = "";
  document.getElementById("form-criteria").value = "";

  document.getElementById("assignment-modal").classList.remove("hidden");
}

/**
 * 과제 수정 모달 열기 (기존 값 주입)
 */
function openEditModal(id) {
  const item = assignments.find(a => a.id === id);
  if (!item) return;

  // 상세 모달이 열려있다면 닫음
  closeDetailModal();

  document.getElementById("modal-title").textContent = "과제 수정";
  document.getElementById("btn-save-submit").textContent = "수정하기";
  document.getElementById("modal-assignment-id").value = item.id;
  
  document.getElementById("form-subject").value = item.subject;
  document.getElementById("form-title").value = item.title;
  document.getElementById("form-due-date").value = item.dueDate;
  document.getElementById("form-due-time").value = item.dueTime;
  document.getElementById("form-submit-method").value = item.submitMethod;
  document.getElementById("form-status").value = item.status;
  document.getElementById("form-description").value = item.description;
  document.getElementById("form-volume").value = item.volume;
  document.getElementById("form-criteria").value = item.criteria;

  document.getElementById("assignment-modal").classList.remove("hidden");
}

/**
 * 과제 등록/수정 모달 닫기
 */
function closeAssignmentModal() {
  document.getElementById("assignment-modal").classList.add("hidden");
}

/**
 * 과제 저장 및 수정 서브밋 처리
 */
function saveAssignment() {
  const idVal = document.getElementById("modal-assignment-id").value;
  
  const subject = document.getElementById("form-subject").value.trim();
  const title = document.getElementById("form-title").value.trim();
  const dueDate = document.getElementById("form-due-date").value;
  const dueTime = document.getElementById("form-due-time").value;
  const submitMethod = document.getElementById("form-submit-method").value;
  const status = document.getElementById("form-status").value;
  const description = document.getElementById("form-description").value.trim();
  const volume = document.getElementById("form-volume").value.trim();
  const criteria = document.getElementById("form-criteria").value.trim();

  // 필수값 검증
  if (!subject || !title || !dueDate || !dueTime) {
    alert("필수 입력값을 채워주세요.");
    return;
  }

  const assignmentData = {
    subject,
    title,
    dueDate,
    dueTime,
    submitMethod,
    status,
    description,
    volume,
    criteria
  };

  if (idVal) {
    // 수정 모드
    const index = assignments.findIndex(a => a.id === parseInt(idVal));
    if (index !== -1) {
      assignments[index] = { ...assignments[index], ...assignmentData };
    }
  } else {
    // 신규 생성 모드
    const newAssignment = {
      id: Date.now(), // 고유 ID용 타임스탬프
      ...assignmentData
    };
    assignments.push(newAssignment);
  }

  saveData();
  closeAssignmentModal();
  renderApp();
}

/**
 * 카드 하단에서 진행 상태를 직접 바꿨을 때의 이벤트 핸들러
 */
function handleCardStatusChange(id, newStatus) {
  const index = assignments.findIndex(a => a.id === id);
  if (index !== -1) {
    assignments[index].status = newStatus;
    saveData();
    renderApp();
  }
}

/**
 * 과제 삭제 처리 함수
 */
function deleteAssignment(id) {
  if (confirm("정말로 이 과제를 삭제하시겠습니까?")) {
    assignments = assignments.filter(a => a.id !== id);
    saveData();
    renderApp();
    return true;
  }
  return false;
}

// ==========================================
// 6. 상세 보기 모달 관련 로직
// ==========================================

let activeDetailId = null; // 상세 보기 중인 과제 ID

/**
 * 과제 상세 보기 모달 열기
 */
function openDetailModal(id) {
  const item = assignments.find(a => a.id === id);
  if (!item) return;

  activeDetailId = id;
  const dday = calculateDDay(item.dueDate, item.dueTime);

  // 정보 바인딩
  document.getElementById("detail-subject").textContent = item.subject;
  document.getElementById("detail-title").textContent = item.title;
  document.getElementById("detail-due-datetime").textContent = `${item.dueDate} ${item.dueTime}`;
  
  // 남은 시간 뱃지 텍스트 및 스타일 주입
  const remainingBadge = document.getElementById("detail-remaining-time");
  remainingBadge.textContent = item.status === "done" ? "제출 완료" : dday.text;
  remainingBadge.className = `meta-value ${dday.isUrgent && item.status !== 'done' ? 'highlight-remaining' : ''}`;

  document.getElementById("detail-submit-method").textContent = SUBMIT_METHODS[item.submitMethod];
  
  // 상세 모달 안의 실시간 상태 수정 드롭다운 바인딩
  const statusSelect = document.getElementById("detail-status-select");
  statusSelect.value = item.status;
  // 드롭다운 배경 스타일 갱신
  statusSelect.className = `status-${item.status}`;

  // 텍스트 필드 렌더링 (값이 비어있을 땐 기본 안내 문구 표시)
  document.getElementById("detail-description").textContent = item.description || "과제 설명이 없습니다.";
  document.getElementById("detail-volume").textContent = item.volume || "분량 정보가 지정되지 않았습니다.";
  document.getElementById("detail-criteria").textContent = item.criteria || "평가 기준이 기재되지 않았습니다.";

  document.getElementById("detail-modal").classList.remove("hidden");
}

/**
 * 상세 보기 모달 닫기
 */
function closeDetailModal() {
  document.getElementById("detail-modal").classList.add("hidden");
  activeDetailId = null;
}

/**
 * 상세 모달 내부에서 상태 드롭다운을 직접 변경했을 때
 */
function handleDetailStatusChange() {
  if (!activeDetailId) return;
  const statusSelect = document.getElementById("detail-status-select");
  const newStatus = statusSelect.value;

  // 데이터 업데이트
  const index = assignments.findIndex(a => a.id === activeDetailId);
  if (index !== -1) {
    assignments[index].status = newStatus;
    saveData();
    
    // 모달 내 실시간 스타일 및 잔여 기간 표시 리렌더링
    statusSelect.className = `status-${newStatus}`;
    const dday = calculateDDay(assignments[index].dueDate, assignments[index].dueTime);
    const remainingBadge = document.getElementById("detail-remaining-time");
    remainingBadge.textContent = newStatus === "done" ? "제출 완료" : dday.text;
    remainingBadge.className = `meta-value ${dday.isUrgent && newStatus !== 'done' ? 'highlight-remaining' : ''}`;

    renderApp();
  }
}

/**
 * 상세 보기 모달 내 수정 버튼 트리거
 */
function handleEditFromDetail() {
  if (activeDetailId) {
    openEditModal(activeDetailId);
  }
}

/**
 * 상세 보기 모달 내 삭제 버튼 트리거
 */
function handleDeleteFromDetail() {
  if (activeDetailId) {
    const success = deleteAssignment(activeDetailId);
    if (success) {
      closeDetailModal();
    }
  }
}

// ==========================================
// 7. 더미 데이터 로더 (최초 사용성 가이드용)
// ==========================================

function getDummyAssignments() {
  const today = new Date();
  
  // 1. 오늘 마감 더미
  const dateToday = today.toISOString().split("T")[0];
  
  // 2. 내일 마감 더미
  const tomorrow = new Date();
  tomorrow.setDate(today.getDate() + 1);
  const dateTomorrow = tomorrow.toISOString().split("T")[0];

  // 3. 3일 뒤 마감 더미
  const threeDays = new Date();
  threeDays.setDate(today.getDate() + 3);
  const dateThreeDays = threeDays.toISOString().split("T")[0];

  // 4. 이미 완료된 먼 미래의 과제 더미
  const farFuture = new Date();
  farFuture.setDate(today.getDate() + 10);
  const dateFarFuture = farFuture.toISOString().split("T")[0];

  return [
    {
      id: 1,
      subject: "웹프로그래밍",
      title: "HTML/CSS 포트폴리오 웹사이트 제작",
      dueDate: dateToday,
      dueTime: "18:00",
      submitMethod: "lms",
      status: "in_progress",
      description: "본인의 인적사항 및 프로젝트 경험을 소개하는 포트폴리오 사이트를 작성합니다.\n- 반응형 레이아웃 필수\n- Semantic Tag 적용 필수\n- GitHub Pages 배포 링크 제출",
      volume: "index.html 및 style.css 제출",
      criteria: "레이아웃 완성도 40%, CSS 속성 활용도 30%, 디바이스 호환성 30%"
    },
    {
      id: 2,
      subject: "알고리즘분석",
      title: "정렬 알고리즘 시간복잡도 비교 과제",
      dueDate: dateTomorrow,
      dueTime: "23:59",
      submitMethod: "email",
      status: "todo",
      description: "Bubble, Quick, Merge Sort 알고리즘의 동작 시간을 분석하여 정리합니다.\n랜덤 숫자 10만 개를 생성하여 각 알고리즘별 수행 시간을 초 단위로 리포트하세요.",
      volume: "A4 용지 3장 내외 보고서",
      criteria: "코드 구현 완성도 40%, 실행시간 표 작성 여부 40%, 결과 도출 논리성 20%"
    },
    {
      id: 3,
      subject: "영어회화2",
      title: "자유 주제 발표 스크립트 작성",
      dueDate: dateThreeDays,
      dueTime: "13:00",
      submitMethod: "print",
      status: "draft",
      description: "본인이 관심 있는 학문적 대상을 하나 선정하여 5분간 발표하기 위한 사전 대본을 영문으로 작성하여 제출합니다.",
      volume: "A4 용지 1장 분량 (글자 크기 11pt, 줄간격 160%)",
      criteria: "어휘 적절성 30%, 표현의 다양성 30%, 논리 전개 40%"
    },
    {
      id: 4,
      subject: "컴퓨터네트워크",
      title: "Wireshark 활용 패킷 캡처 실습 리포트",
      dueDate: dateFarFuture,
      dueTime: "23:59",
      submitMethod: "lms",
      status: "done",
      description: "Wireshark를 실행한 뒤 HTTP와 HTTPS 통신 패킷을 비교 분석하고, TCP 3-Way Handshake 세션을 캡처하여 요약합니다.",
      volume: "캡처본 포함 PDF 파일 1부",
      criteria: "올바른 세션 캡처 인증샷 제출 여부 50%, 분석 내용 정확성 50%"
    }
  ];
}
