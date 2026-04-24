import { initializeApp } from "https://www.gstatic.com/firebasejs/12.12.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signOut, updateProfile, updatePassword, EmailAuthProvider, reauthenticateWithCredential } from "https://www.gstatic.com/firebasejs/12.12.1/firebase-auth.js";
import { getFirestore, collection, addDoc, onSnapshot, query, orderBy, where, or, serverTimestamp, doc, getDoc, updateDoc, deleteDoc, arrayUnion, arrayRemove, setDoc } from "https://www.gstatic.com/firebasejs/12.12.1/firebase-firestore.js";

// ⚠️ PASTE CONFIG FIREBASE CỦA BẠN VÀO ĐÂY
const firebaseConfig = {
    apiKey: "AIzaSyAyfHC7F7-q2g6Ciw59BKWbYifFK6VPuWM",
    authDomain: "cd-social.firebaseapp.com",
    projectId: "cd-social",
    storageBucket: "cd-social.firebasestorage.app",
    messagingSenderId: "22843025332",
    appId: "1:22843025332:web:c356bed841ba86afd634e1"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// === STATE VARIABLES ===
let currentUser = null;
let myUserData = {};
let allUsers = [];
let myFriendships = [];
let allGroups = []; 
let currentFeedView = 'all'; 
let viewingProfileUid = null; 
let currentProfileData = {};
let currentChatUnsubscribe = null;
let currentReplyTo = null; 
let currentViewingGroup = null; 
let currentGroupPostsUnsubscribe = null; 
let unreadChats = {}; // THÊM BIẾN NÀY ĐỂ LƯU TRẠNG THÁI TIN NHẮN TỪNG NGƯỜI

// === UTILITIES ===
window.showToast = (msg) => Swal.fire({ text: msg, icon: 'info', toast: true, position: 'top-end', showConfirmButton: false, timer: 2000 });
const getAvatar = (name, url) => url || `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=007aff&color=fff&bold=true`;
const getContrastColor = (hexcolor) => {
    hexcolor = hexcolor.replace("#", "");
    const r = parseInt(hexcolor.substr(0,2), 16), g = parseInt(hexcolor.substr(2,2), 16), b = parseInt(hexcolor.substr(4,2), 16);
    return (((r * 299) + (g * 587) + (b * 114)) / 1000) >= 160; 
};
const formatLinks = (text) => {
    if (!text) return '';
    return text.replace(/(https?:\/\/[^\s]+)/g, '<a href="$1" target="_blank" class="text-link" onclick="event.stopPropagation()">$1</a>');
};

// TICK XANH VIP
const isVIP = (uid) => {
    const u = allUsers.find(x => x.id === uid);
    return u && (u.email === 'dangcanh13102008@gmail.com' || u.email === 'linhkimnguyen01@gmail.com');
};
const verifyIcon = `<svg style="margin-left:4px; vertical-align:middle; margin-top:-2px;" width="16" height="16" viewBox="0 0 24 24" fill="#007aff"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>`;

// TRÌNH XEM ẢNH FULL MÀN HÌNH
window.viewFullImage = (url) => {
    if (!url || url.includes('ui-avatars.com')) { showToast("Chưa có ảnh để xem"); return; }
    Swal.fire({
        imageUrl: url, imageAlt: 'Ảnh phóng to', width: 'auto', padding: 0,
        background: 'transparent', backdrop: 'rgba(0,0,0,0.9)',
        showConfirmButton: false, showCloseButton: true,
        customClass: { closeButton: 'custom-close-btn', image: 'swal-full-img' }
    });
};
window.viewProfileImage = (type) => viewFullImage(type === 'cover' ? currentProfileData.coverUrl : currentProfileData.avatarUrl);

// === APP LOGIC ===
window.sharePost = async (pid, colName = 'posts') => {
    const postLink = `${window.location.origin}${window.location.pathname}?post=${pid}&col=${colName}`;
    try {
        await navigator.clipboard.writeText(postLink);
        Swal.fire({ title: 'Đã sao chép liên kết!', text: 'Dán link này để chia sẻ.', icon: 'success', timer: 2500, showConfirmButton: false });
    } catch (err) { showToast("Lỗi sao chép."); }
};

window.switchView = (viewName, targetUid = null, extraParam = null) => {
    ['view-feed', 'view-friends', 'view-profile', 'view-single-post', 'view-groups'].forEach(id => { const el = document.getElementById(id); if(el) el.classList.remove('active'); });
    ['nav-btn-feed', 'nav-btn-friends', 'nav-btn-groups', 'bot-btn-feed', 'bot-btn-friends', 'bot-btn-profile', 'bot-btn-groups'].forEach(id => { const el = document.getElementById(id); if(el) el.classList.remove('active'); });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (viewName !== 'single-post' && window.location.search.includes('post=')) window.history.replaceState({}, '', window.location.pathname);

    if (viewName === 'feed') {
        document.getElementById('view-feed').classList.add('active');
        document.getElementById('nav-btn-feed').classList.add('active'); document.getElementById('bot-btn-feed').classList.add('active');
        currentFeedView = 'all'; loadFeedPosts();
    } else if (viewName === 'friends') {
        document.getElementById('view-friends').classList.add('active');
        document.getElementById('nav-btn-friends').classList.add('active'); document.getElementById('bot-btn-friends').classList.add('active');
    } else if (viewName === 'profile') {
        document.getElementById('view-profile').classList.add('active');
        document.getElementById('bot-btn-profile').classList.add('active');
        viewingProfileUid = targetUid || currentUser.uid;
        loadProfileData(viewingProfileUid);
    } else if (viewName === 'single-post') {
        document.getElementById('view-single-post').classList.add('active');
        loadSinglePost(targetUid, extraParam || 'posts'); 
    } else if (viewName === 'groups') {
        document.getElementById('view-groups').classList.add('active');
        document.getElementById('nav-btn-groups').classList.add('active'); document.getElementById('bot-btn-groups').classList.add('active');
        if(targetUid) openGroupDetail(targetUid); else if (currentViewingGroup) openGroupDetail(currentViewingGroup.id);
    }
};

window.filterFeed = (type) => { currentFeedView = type; document.querySelectorAll('#view-feed .menu-item').forEach(i => i.classList.remove('active')); if(type === 'liked') document.getElementById('feed-btn-liked').classList.add('active'); loadFeedPosts(); };
window.switchFriendTab = (type, title) => { document.querySelectorAll('.friends-sidebar .menu-item').forEach(el => el.classList.remove('active')); const activeTab = document.getElementById(`tab-${type}`); if(activeTab) activeTab.classList.add('active'); document.getElementById('friend-section-title').innerText = title; ['friends-grid-suggestions', 'friends-grid-requests', 'friends-grid-all'].forEach(id => { const el = document.getElementById(id); if(el) el.style.display = 'none'; }); const activeGrid = document.getElementById(`friends-grid-${type}`); if(activeGrid) activeGrid.style.display = 'grid'; };
window.switchProfileTab = (target, element) => { document.querySelectorAll('.p-tab').forEach(el => el.classList.remove('active')); element.classList.add('active'); document.querySelectorAll('.p-content').forEach(el => el.classList.remove('active')); document.getElementById(`ptab-${target}`).classList.add('active'); };

onAuthStateChanged(auth, async (user) => {
    if (user) {
        currentUser = user;
        const displayName = user.displayName || user.email.split('@')[0];
        
        // 1. Lấy dữ liệu hoặc Cấp phát ID 10 số độc quyền
        const userRef = doc(db, "users", currentUser.uid);
        const uDoc = await getDoc(userRef);
        let uData = uDoc.exists() ? uDoc.data() : {};
        
        if (!uData.userCode) {
            // Tạo ngẫu nhiên 10 số: Từ 1.000.000.000 đến 9.999.999.999
            uData.userCode = Math.floor(1000000000 + Math.random() * 9000000000).toString();
        }
        
        await setDoc(userRef, { uid: currentUser.uid, displayName: displayName, email: user.email, userCode: uData.userCode }, { merge: true });
        myUserData = { ...uData, displayName: displayName, email: user.email };
        
        // 2. Load Avatar lên thanh điều hướng
        const finalAvatar = getAvatar(displayName, myUserData.avatarUrl);
        document.getElementById('global-nav-avatar').style.backgroundImage = `url('${finalAvatar}')`;
        document.getElementById('feed-sidebar-avatar').style.backgroundImage = `url('${finalAvatar}')`;
        document.getElementById('feed-post-avatar').style.backgroundImage = `url('${finalAvatar}')`;
        document.getElementById('feed-current-user-name').innerText = displayName;
        
        document.getElementById('page-loader').style.display = 'none';
        document.getElementById('top-navbar').style.display = 'flex';
        
        // 3. Khởi chạy Cỗ máy tìm kiếm Thời gian thực
        initSearchLogic();
        // 4. Bật hệ thống quét Trạng thái Online/Offline
        initPresenceLogic();

        const urlParams = new URLSearchParams(window.location.search);
        if (urlParams.get('post')) switchView('single-post', urlParams.get('post'), urlParams.get('col') || 'posts'); else switchView('feed');
        initGlobalRealtime();
    } else { window.location.href = 'index.html'; }
});

window.handleLogout = () => { Swal.fire({ title: 'Đăng xuất?', icon: 'warning', showCancelButton: true, confirmButtonText:'Đăng xuất' }).then((r) => { if (r.isConfirmed) signOut(auth); }); };

window.changePassword = async () => {
    const { value: oldPassword } = await Swal.fire({ title: 'Xác thực', input: 'password', showCancelButton: true, confirmButtonText: 'Tiếp tục' });
    if (!oldPassword) return;
    Swal.fire({title: 'Đang xác thực...', didOpen: () => Swal.showLoading()});
    try {
        const credential = EmailAuthProvider.credential(currentUser.email, oldPassword);
        await reauthenticateWithCredential(currentUser, credential);
        const { value: newPassword } = await Swal.fire({ title: 'Đổi mật khẩu', input: 'password', showCancelButton: true, confirmButtonText: 'Cập nhật' });
        if (newPassword) {
            if (newPassword.length < 6) return Swal.fire('Lỗi', 'Mật khẩu phải từ 6 ký tự', 'error');
            Swal.fire({title: 'Đang cập nhật...', didOpen: () => Swal.showLoading()});
            await updatePassword(currentUser, newPassword);
            Swal.fire('Thành công', 'Đổi mật khẩu thành công.', 'success');
        }
    } catch(error) { Swal.fire('Lỗi', 'Mật khẩu không đúng', 'error'); }
};

function initGlobalRealtime() {
    onSnapshot(collection(db, "users"), (snap) => {
        allUsers = []; snap.forEach(d => allUsers.push({ id: d.id, ...d.data() }));
        renderFriendsUI(); renderFeedContacts();
        if(viewingProfileUid) renderProfileFriendsGrid(viewingProfileUid);
    });
    onSnapshot(query(collection(db, "friendships"), or(where("sender", "==", currentUser.uid), where("receiver", "==", currentUser.uid))), (snap) => {
        myFriendships = []; snap.forEach(d => myFriendships.push({ id: d.id, ...d.data() }));
        renderFriendsUI(); renderFeedContacts();
        if(viewingProfileUid === currentUser.uid) renderProfileFriendsGrid(currentUser.uid);
    });
    onSnapshot(collection(db, "groups"), (snap) => {
        allGroups = []; snap.forEach(d => allGroups.push({ id: d.id, ...d.data() }));
        renderGroupsSidebar();
        if(currentViewingGroup) openGroupDetail(currentViewingGroup.id);
    });
    // RADAR QUÉT THÔNG BÁO TIN NHẮN MỚI
    // RADAR QUÉT THÔNG BÁO TIN NHẮN MỚI
    onSnapshot(query(collection(db, "chats"), where("users", "array-contains", currentUser.uid)), (snap) => {
        let unreadCount = 0;
        unreadChats = {}; // Reset danh sách chưa đọc mỗi khi có thay đổi
        
        snap.forEach(docSnap => {
            const data = docSnap.data();
            if (data.lastSender && data.lastSender !== currentUser.uid && data.isRead === false) {
                const btn = document.getElementById('chat-send-btn');
                const currentChatId = btn ? btn.dataset.chatid : null;
                const win = document.getElementById('chat-window');
                const isChatOpen = win ? win.style.display === 'flex' : false;
                
                // Nếu đang mở đúng cái chat đó thì đánh dấu đã đọc
                if (isChatOpen && currentChatId === docSnap.id) {
                    updateDoc(doc(db, "chats", docSnap.id), { isRead: true });
                } else {
                    unreadCount++; 
                    unreadChats[docSnap.id] = true; // Lưu lại ID của phòng chat chưa đọc
                }
            }
        });
        
        // Cập nhật số trên chuông thông báo tổng
        const badge = document.getElementById('msg-badge');
        if (badge) {
            badge.innerText = unreadCount;
            badge.style.display = unreadCount > 0 ? 'flex' : 'none';
        }
        
        // Bắt buộc render lại danh sách bạn bè để cập nhật chấm đỏ
        renderMessengerList();
    });
}

function getFriendStatus(targetUid) {
    if (targetUid === currentUser.uid) return { status: 'self' };
    const f = myFriendships.find(f => (f.sender === currentUser.uid && f.receiver === targetUid) || (f.receiver === currentUser.uid && f.sender === targetUid));
    if (!f) return { status: 'none' };
    if (f.status === 'accepted') return { status: 'friends', fid: f.id };
    if (f.status === 'pending' && f.sender === currentUser.uid) return { status: 'sent', fid: f.id };
    if (f.status === 'pending' && f.receiver === currentUser.uid) return { status: 'received', fid: f.id };
}

function renderFriendsUI() {
    if (!currentUser || allUsers.length === 0) return;
    let sHTML = '', rHTML = '', aHTML = '';
    allUsers.forEach(u => {
        if (u.id === currentUser.uid) return;
        const a = getAvatar(u.displayName || 'Người dùng', u.avatarUrl), n = u.displayName || 'Người dùng';
        const fStat = getFriendStatus(u.id);
        const cardBase = `<div class="card" style="padding:15px; margin:0; display:flex; flex-direction:column; gap:10px; align-items:center; text-align:center;"><div class="avatar" style="width:70px; height:70px; background-image: url('${a}')" onclick="switchView('profile', '${u.id}')"></div><div style="font-weight:600; font-size:15px;" onclick="switchView('profile', '${u.id}')">${n}</div><div style="width:100%; display:flex; flex-direction:column; gap:5px;">`;
        if (fStat.status === 'friends') aHTML += `${cardBase}<button class="btn-main" onclick="openChat('${u.id}', '${n}', '${a}')">Nhắn tin</button><button class="btn-sub" onclick="actionFriend('delete', '${fStat.fid}')">Hủy kết bạn</button></div></div>`;
        else if (fStat.status === 'received') rHTML += `${cardBase}<button class="btn-main" onclick="actionFriend('accept', '${fStat.fid}')">Xác nhận</button><button class="btn-sub" onclick="actionFriend('delete', '${fStat.fid}')">Xóa</button></div></div>`;
        else if (fStat.status === 'sent') sHTML += `${cardBase}<button class="btn-sub" onclick="actionFriend('delete', '${fStat.fid}')">Hủy lời mời</button></div></div>`;
        else sHTML += `${cardBase}<button class="btn-main" onclick="actionFriend('add', '${u.id}')">Thêm bạn bè</button></div></div>`;
    });
    const elSug = document.getElementById('friends-grid-suggestions'); if(elSug) elSug.innerHTML = sHTML || `<div style="grid-column:1/-1; text-align:center; padding:20px; color:var(--text-muted);">Không có gợi ý mới.</div>`;
    const elReq = document.getElementById('friends-grid-requests'); if(elReq) elReq.innerHTML = rHTML || `<div style="grid-column:1/-1; text-align:center; padding:20px; color:var(--text-muted);">Chưa có lời mời.</div>`;
    const elAll = document.getElementById('friends-grid-all'); if(elAll) elAll.innerHTML = aHTML || `<div style="grid-column:1/-1; text-align:center; padding:20px; color:var(--text-muted);">Chưa có bạn bè.</div>`;
}

window.actionFriend = async (action, id) => {
    try {
        if(action === 'add') await addDoc(collection(db, "friendships"), { sender: currentUser.uid, receiver: id, status: 'pending' });
        if(action === 'accept') await updateDoc(doc(db, "friendships", id), { status: 'accepted' });
        if(action === 'delete') await deleteDoc(doc(db, "friendships", id));
    } catch(e) { Swal.fire('Lỗi', e.message, 'error'); }
};

// === FIX 100%: DỮ LIỆU CÁ NHÂN & CHỐNG MẤT LINK ===
async function loadProfileData(uid) {
    const isMe = (uid === currentUser.uid);
    ['btn-profile-edit-cover', 'btn-profile-edit-avatar', 'btn-profile-edit-bio', 'btn-profile-edit-work', 'btn-profile-edit-places'].forEach(id => { const el = document.getElementById(id); if(el) el.style.display = isMe ? 'block' : 'none'; });
    const settingsTab = document.querySelector('.p-tab[onclick*="settings"]'); if(settingsTab) settingsTab.style.display = isMe ? 'block' : 'none';
    
    const docSnap = await getDoc(doc(db, "users", uid));
    let tData = docSnap.exists() ? docSnap.data() : {}, tName = tData.displayName || "Người dùng";
    
    currentProfileData = tData; 

    document.getElementById('profile-name').innerText = tName;
    // Dán đoạn này vào trong hàm loadProfileData, ngay dưới dòng gán profile-name
    document.getElementById('profile-id-text').innerText = "ID: " + (tData.userCode || 'Đang cập nhật...');
    document.getElementById('profile-cover').style.backgroundImage = tData.coverUrl ? `url('${tData.coverUrl}')` : '';
    const aUrl = getAvatar(tName, tData.avatarUrl);
    document.getElementById('profile-main-avatar').style.backgroundImage = `url('${aUrl}')`;
    
    const bioElement = document.getElementById('profile-bio-text');
    if (tData.bio) { bioElement.innerHTML = formatLinks(tData.bio); } 
    else { bioElement.innerText = "Chưa có tiểu sử."; }

    document.getElementById('profile-txt-work').innerText = tData.work_edu || "Chưa có thông tin.";
    document.getElementById('profile-txt-places').innerText = tData.places_lived || "Chưa có thông tin.";
    
    const actArea = document.getElementById('profile-actions-area');
    if(!isMe) {
        const stat = getFriendStatus(uid);
        if(stat.status === 'friends') actArea.innerHTML = `<button class="btn-sub" onclick="openChat('${uid}', '${tName}', '${aUrl}')">💬 Nhắn tin</button>`;
        else if(stat.status === 'received') actArea.innerHTML = `<button class="btn-main" onclick="actionFriend('accept', '${stat.fid}')">Xác nhận</button>`;
        else if(stat.status === 'sent') actArea.innerHTML = `<button class="btn-sub" onclick="actionFriend('delete', '${stat.fid}')">Hủy lời mời</button>`;
        else actArea.innerHTML = `<button class="btn-main" onclick="actionFriend('add', '${uid}')">Thêm bạn bè</button>`;
    } else {
        actArea.innerHTML = `<button class="btn-sub" onclick="editProfileField('displayName', 'Đổi tên mới')">Đổi tên</button>`;
    }
    renderProfileFriendsGrid(uid); loadProfilePosts(uid);
}
// Dán hàm copy này ở phía dưới hàm loadProfileData
    window.copyUserCode = () => {
        const text = document.getElementById('profile-id-text').innerText.replace('ID: ', '');
        if(text && text !== 'Đang cập nhật...') {
            navigator.clipboard.writeText(text);
            showToast("Đã copy ID: " + text);
        }
    };

async function renderProfileFriendsGrid(uid) {
    onSnapshot(query(collection(db, "friendships"), or(where("sender", "==", uid), where("receiver", "==", uid))), (snap) => {
        let fIds = []; snap.forEach(d => { const f = d.data(); if(f.status==='accepted') fIds.push(f.sender===uid ? f.receiver : f.sender); });
        document.getElementById('profile-friend-count').innerText = `${fIds.length} bạn bè`;
        let html = ''; fIds.forEach(id => {
            const u = allUsers.find(x => x.id === id); if(u) html += `<div style="display:flex; align-items:center; gap:12px; padding:12px; border:0.5px solid var(--border-color); border-radius:12px; cursor:pointer;" onclick="switchView('profile', '${u.id}')"><div class="avatar" style="background-image:url('${getAvatar(u.displayName, u.avatarUrl)}')"></div><div style="font-weight:500;">${u.displayName}</div></div>`;
        });
        document.getElementById('profile-friends-grid').innerHTML = html || `<div style="text-align:center; padding:20px; color:var(--text-muted);">Chưa có bạn bè.</div>`;
    });
}

// KHÔI PHỤC TÍNH NĂNG ĐỔI TÊN 1 LẦN
window.editProfileField = async (field, promptTxt) => {
    if (field === 'displayName' && myUserData.nameChanged) {
        Swal.fire('Từ chối', 'Bạn chỉ được phép đổi tên 1 lần duy nhất!', 'error');
        return;
    }

    const { value: val } = await Swal.fire({ title: promptTxt, input: 'text', inputValue: myUserData[field]||'', showCancelButton: true });
    if (val !== undefined) {
        let updateData = { [field]: val.trim() };
        if (field === 'displayName') updateData.nameChanged = true;
        
        await setDoc(doc(db, "users", currentUser.uid), updateData, { merge: true });
        myUserData[field] = val.trim(); 
        
        if (field === 'displayName') {
            currentUser.displayName = val.trim();
            myUserData.nameChanged = true;
        }
        loadProfileData(currentUser.uid);
    }
};

// BỘ LỌC BẢO MẬT (CHỐNG LEAK BÀI VIẾT NHÓM KÍN)
function checkPrivacy(p, colName = 'posts') {
    // Nếu post có groupId, ép nó thành group_posts dù truyền vào là gì
    const actualCol = p.groupId ? 'group_posts' : colName;
    
    if (actualCol === 'group_posts') {
        const group = allGroups.find(g => g.id === p.groupId);
        if (!group) return false; // Nhóm bị xóa -> Ẩn bài
        const gPrivacy = group.privacy || 'public'; // CHỐNG LỖI CŨ
        const isMember = group.members && group.members.includes(currentUser.uid);
        if (gPrivacy === 'private' && !isMember) return false; // Không cho người ngoài xem
        return true;
    }
    
    const isMe = p.userId === currentUser.uid;
    const isFriend = getFriendStatus(p.userId).status === 'friends';
    const privacy = p.privacy || 'public'; 
    if (privacy === 'private' && !isMe) return false;
    if (privacy === 'friends' && !isMe && !isFriend) return false;
    return true;
}

let globalFeedPosts = [], globalFeedGroupPosts = [];

function loadFeedPosts() {
    const box = document.getElementById('feed-posts-container');
    const renderMergedFeed = () => {
        box.innerHTML = ""; let has = false;
        let all = [...globalFeedPosts, ...globalFeedGroupPosts].sort((a,b) => (b.timestamp?.seconds||0) - (a.timestamp?.seconds||0));
        all.forEach(p => {
            if (!checkPrivacy(p, p.col)) return; // Bảo mật tối đa
            
            const isL = p.likedBy?.includes(currentUser.uid);
            if (currentFeedView === 'liked' && !isL) return;
            has = true; box.insertAdjacentHTML('beforeend', generatePostHTML(p.id, p, isL, p.col));
        });
        if (!has) box.innerHTML = `<div class="card" style="padding:40px; text-align:center; color:var(--text-muted);">Không có bài viết nào.</div>`;
    };

    onSnapshot(query(collection(db, "posts"), orderBy("timestamp", "desc")), (snap) => {
        globalFeedPosts = []; snap.forEach(d => globalFeedPosts.push({ id: d.id, col: 'posts', ...d.data() })); renderMergedFeed();
    });
    onSnapshot(query(collection(db, "group_posts"), orderBy("timestamp", "desc")), (snap) => {
        globalFeedGroupPosts = []; snap.forEach(d => globalFeedGroupPosts.push({ id: d.id, col: 'group_posts', ...d.data() })); renderMergedFeed();
    });
}

let profilePosts = [], profileGroupPosts = [];

function loadProfilePosts(uid) {
    const box = document.getElementById('profile-posts-container');
    const renderMergedProfile = () => {
        box.innerHTML = ""; let has = false;
        let all = [...profilePosts, ...profileGroupPosts].sort((a,b) => (b.timestamp?.seconds||0) - (a.timestamp?.seconds||0));
        all.forEach(p => {
            // Nếu là trang người khác, họ không được thấy post trong nhóm kín (trừ khi họ cũng trong nhóm)
            if (!checkPrivacy(p, p.col) && p.userId !== currentUser.uid) return;
            
            has = true; box.insertAdjacentHTML('beforeend', generatePostHTML(p.id, p, p.likedBy?.includes(currentUser.uid), p.col));
        });
        if (!has) box.innerHTML = `<div class="card" style="padding:40px; text-align:center; color:var(--text-muted);">Chưa có bài viết.</div>`;
    };

    onSnapshot(query(collection(db, "posts"), where("userId", "==", uid)), (snap) => {
        profilePosts = []; snap.forEach(d => profilePosts.push({ id: d.id, col: 'posts', ...d.data() })); renderMergedProfile();
    });
    onSnapshot(query(collection(db, "group_posts"), where("userId", "==", uid)), (snap) => {
        profileGroupPosts = []; snap.forEach(d => profileGroupPosts.push({ id: d.id, col: 'group_posts', ...d.data() })); renderMergedProfile();
    });
}

window.loadSinglePost = (pid, colName = 'posts') => {
    onSnapshot(doc(db, colName, pid), (docSnap) => {
        const box = document.getElementById('single-post-container');
        if (docSnap.exists()) {
            const p = docSnap.data();
            if (!checkPrivacy(p, colName)) { 
                box.innerHTML = `<div class="card" style="padding:40px; text-align:center; color:var(--danger);">Bài viết này nằm trong nhóm Kín. Bạn phải tham gia nhóm mới có thể xem!</div>`; 
                return; 
            }
            box.innerHTML = generatePostHTML(docSnap.id, p, docSnap.data().likedBy?.includes(currentUser.uid), colName);
        } else box.innerHTML = `<div class="card" style="padding:40px; text-align:center; color:var(--text-muted);">Bài viết đã bị xóa.</div>`;
    });
};

/* === THAY THẾ TOÀN BỘ HÀM generatePostHTML === */
function generatePostHTML(pid, p, isL, colName = 'posts') {
    const actualColName = p.groupId ? 'group_posts' : colName;
    
    // TẠO MÃ ĐỘC NHẤT CHO MỖI LẦN RENDER (FIX LỖI LÚ NÚT BÌNH LUẬN)
    const renderId = Math.random().toString(36).substring(2, 10);
    const domId = `${pid}-${renderId}`;

    const tStr = p.timestamp ? p.timestamp.toDate().toLocaleString('vi-VN', {hour:'2-digit', minute:'2-digit'}) : "Vừa xong";
    const aUrl = getAvatar(p.authorName, p.authorAvatar);
    const safePostContent = formatLinks(p.content);
    
    const authorTick = isVIP(p.userId) ? verifyIcon : '';
    let privacyIcon = p.privacy === 'friends' ? '👥' : (p.privacy === 'private' ? '🔒' : '🌐');

    let headerAvatarHtml = `<div class="avatar" style="background-image:url('${aUrl}')" onclick="switchView('profile', '${p.userId}')"></div>`;
    let headerTextHtml = `<div class="author-name" onclick="switchView('profile', '${p.userId}')">${p.authorName} ${authorTick}</div><div class="post-meta">${tStr} • ${privacyIcon}</div>`;
    let canDelete = (p.userId === currentUser.uid);

    if (actualColName === 'group_posts' && p.groupId) {
        const group = allGroups.find(g => g.id === p.groupId);
        if (group) {
            const gPrivacy = group.privacy || 'public';
            privacyIcon = gPrivacy === 'private' ? '🔒' : '🌐';
            canDelete = (p.userId === currentUser.uid || group.adminId === currentUser.uid);
            const groupTick = isVIP(group.adminId) ? verifyIcon : '';
            
            headerAvatarHtml = `<div style="position: relative; width: 44px; height: 44px; flex-shrink: 0; cursor: pointer; margin-right: 5px;" onclick="switchView('groups', '${p.groupId}')"><div style="width: 38px; height: 38px; border-radius: 8px; background-size: cover; background-position: center; background-image: url('${group.coverUrl}');"></div><div style="position: absolute; bottom: 0; right: 0; width: 24px; height: 24px; border-radius: 50%; border: 2.5px solid var(--card-bg); background-size: cover; background-position: center; background-image: url('${aUrl}');" onclick="event.stopPropagation(); switchView('profile', '${p.userId}')"></div></div>`;
            headerTextHtml = `<div class="author-name" onclick="switchView('groups', '${p.groupId}')" style="display:flex; align-items:center; font-size:16px;">${group.name} ${groupTick}</div><div class="post-meta" style="display:flex; align-items:center; gap:5px; font-size:13px; margin-top:2px;"><span onclick="switchView('profile', '${p.userId}')" style="font-weight:600; color:var(--text-main); cursor:pointer;">${p.authorName}</span> ${authorTick} • ${tStr} • ${privacyIcon}</div>`;
        }
    }

    let cHtml = ''; (p.comments||[]).forEach(c => {
        const cmtTick = isVIP(c.uid) ? verifyIcon : '';
        cHtml += `<div class="cmt-item"><div class="avatar" style="width:32px; height:32px; background-image:url('${c.avatar}')" onclick="switchView('profile', '${c.uid}')"></div><div style="flex:1;"><div class="cmt-bubble"><div class="cmt-name" onclick="switchView('profile', '${c.uid}')" style="display:flex; align-items:center;">${c.name} ${cmtTick}</div><div>${formatLinks(c.text)}</div></div><div class="cmt-actions"><span class="cmt-action-btn ${c.likes?.includes(currentUser.uid)?'active':''}" onclick="likeComment('${pid}', '${c.id}', '${actualColName}')">Thích ${c.likes?.length?`(${c.likes.length})`:''}</span><span class="cmt-action-btn" onclick="replyComment('${domId}', '${c.name}')">Phản hồi</span>${c.uid===currentUser.uid?`${!c.edited?`<span class="cmt-action-btn" onclick="editComment('${pid}', '${c.id}', '${actualColName}')">Sửa</span>`:'<span style="color:#aaa;">Đã sửa</span>'}<span class="cmt-action-btn danger" onclick="deleteComment('${pid}', '${c.id}', '${actualColName}')">Xóa</span>`:''}</div></div></div>`;
    });
    
    return `<div class="card post-card"><div class="post-header"><div class="post-author" style="align-items: center;">${headerAvatarHtml}<div style="display:flex; flex-direction:column;">${headerTextHtml}</div></div>${canDelete ? `<div class="chat-close-btn" onclick="deletePost('${pid}', '${actualColName}')">✕</div>` : ``}</div>${p.content ? `<div class="post-text">${safePostContent}</div>` : ''}${p.imageUrl ? `<img src="${p.imageUrl}" class="post-img" style="cursor:pointer;" onclick="viewFullImage('${p.imageUrl}')">` : ''}<div class="post-stats"><div>❤️ ${p.likedBy?.length||0}</div><div style="cursor:pointer;" onclick="toggleComments('${domId}')">${p.comments?.length||0} Bình luận</div></div><div class="post-actions"><div class="action-btn ${isL?'liked':''}" onclick="toggleLike('${pid}', ${isL}, '${actualColName}')"><svg width="20" height="20" viewBox="0 0 24 24" fill="${isL?'currentColor':'none'}" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg> Thích</div><div class="action-btn" onclick="toggleComments('${domId}')"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg> Bình luận</div><div class="action-btn" onclick="sharePost('${pid}', '${actualColName}')"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"></path><polyline points="16 6 12 2 8 6"></polyline><line x1="12" y1="2" x2="12" y2="15"></line></svg> Chia sẻ</div></div><div class="comments-area" id="comments-${domId}">${cHtml}<div class="cmt-input-box"><div class="cmt-avatar" style="background-image:url('${getAvatar(currentUser.displayName, myUserData.avatarUrl)}'); border:none;"></div><input type="text" id="input-cmt-${domId}" placeholder="Viết bình luận..." onkeypress="if(event.key === 'Enter') sendComment('${pid}', '${actualColName}', '${domId}')"><div class="btn-send-cmt" onclick="sendComment('${pid}', '${actualColName}', '${domId}')">Gửi</div></div></div></div>`;
}

/* === THAY THẾ 4 HÀM QUẢN LÝ BÌNH LUẬN TƯƠNG ỨNG BÊN DƯỚI NÓ === */
window.toggleLike = async (pid, isL, colName = 'posts') => { await updateDoc(doc(db, colName, pid), { likedBy: isL ? arrayRemove(currentUser.uid) : arrayUnion(currentUser.uid) }); };
window.deletePost = async (pid, colName = 'posts') => { if(confirm("Xóa bài viết này?")) await deleteDoc(doc(db, colName, pid)); };

window.toggleComments = (domId) => { 
    const el = document.getElementById(`comments-${domId}`); 
    if(el) el.style.display = el.style.display === 'block' ? 'none' : 'block'; 
};

window.sendComment = async (pid, colName, domId) => { 
    const inp = document.getElementById(`input-cmt-${domId}`); 
    if(!inp) return;
    const txt = inp.value.trim(); 
    if(txt) { 
        await updateDoc(doc(db, colName, pid), { comments: arrayUnion({ id: Date.now().toString(), uid: currentUser.uid, name: currentUser.displayName, avatar: myUserData.avatarUrl||'', text: txt, likes: [], edited: false }) }); 
        inp.value = ''; 
    } 
};

window.replyComment = (domId, name) => { 
    const inp = document.getElementById(`input-cmt-${domId}`); 
    if(inp) { inp.value = `@${name} `; inp.focus(); }
};

/* CÁC HÀM BÊN DƯỚI (likeComment, deleteComment, editComment...) GIỮ NGUYÊN */


window.likeComment = async (pid, cid, colName = 'posts') => { const pRef = doc(db, colName, pid); const snap = await getDoc(pRef); if(snap.exists()){ let cmts = snap.data().comments || []; const idx = cmts.findIndex(c => c.id === cid); if(idx > -1){ if(!cmts[idx].likes) cmts[idx].likes = []; const lIdx = cmts[idx].likes.indexOf(currentUser.uid); if(lIdx > -1) cmts[idx].likes.splice(lIdx, 1); else cmts[idx].likes.push(currentUser.uid); await updateDoc(pRef, { comments: cmts }); } } };
window.deleteComment = async (pid, cid, colName = 'posts') => { const result = await Swal.fire({ title: "Xóa bình luận này?", icon: 'warning', showCancelButton: true, confirmButtonText: 'Xóa', confirmButtonColor: '#ff3b30' }); if(result.isConfirmed){ const pRef = doc(db, colName, pid); const snap = await getDoc(pRef); if(snap.exists()){ let cmts = snap.data().comments || []; await updateDoc(pRef, { comments: cmts.filter(c => c.id !== cid) }); } } };
window.editComment = async (pid, cid, colName = 'posts') => { const pRef = doc(db, colName, pid); const snap = await getDoc(pRef); if(snap.exists()){ let cmts = snap.data().comments || []; const idx = cmts.findIndex(c => c.id === cid); if(idx > -1 && !cmts[idx].edited){ const { value: newText } = await Swal.fire({ title: 'Sửa bình luận', input: 'text', inputValue: cmts[idx].text, showCancelButton: true, confirmButtonText: 'Cập nhật' }); if(newText && newText.trim() !== cmts[idx].text){ cmts[idx].text = newText.trim(); cmts[idx].edited = true; await updateDoc(pRef, { comments: cmts }); } } } };

let postImageUrlTemp = ''; 
window.openPostModal = async (groupId = null) => {
    postImageUrlTemp = ''; const finalAvatar = getAvatar(currentUser.displayName, myUserData.avatarUrl);
    let privacySelectHtml = `<select id="swal-post-privacy" style="font-size:12px; background:rgba(118,118,128,0.12); border:none; padding:4px 8px; border-radius:10px; color:var(--text-main); font-weight:600; margin-top:2px; outline:none; cursor:pointer;"><option value="public">🌐 Công khai</option><option value="friends">👥 Bạn bè</option><option value="private">🔒 Chỉ mình tôi</option></select>`;
    let groupText = '';
    if (groupId) {
        const group = allGroups.find(g => g.id === groupId);
        if(group) {
            groupText = `<span style="font-size:13px; color:var(--text-muted); font-weight:normal;">▶ Đăng vào nhóm: <b>${group.name}</b></span>`;
            privacySelectHtml = `<span style="font-size:12px; background:rgba(118,118,128,0.12); padding:3px 8px; border-radius:10px; color:var(--text-muted); font-weight:600; margin-top:2px; display:inline-block;">🛡️ Mọi người trong nhóm</span>`;
        }
    }
    const htmlContent = `<div class="create-post-header"><div class="create-post-user"><div class="avatar" style="background-image: url('${finalAvatar}')"></div><div><div class="name" style="margin-bottom:2px;">${currentUser.displayName} ${groupText}</div>${privacySelectHtml}</div></div></div><textarea id="swal-post-input" class="ios-textarea" placeholder="Nội dung bài viết..."></textarea><div id="swal-img-input-container" style="display:none; margin-bottom:15px; display: flex; gap: 8px; animation: fadeIn 0.2s ease;"><input type="text" id="swal-img-url-input" placeholder="Dán link ảnh (URL) vào đây..." style="flex:1; padding: 10px 15px; border-radius: 12px; border: 1px solid var(--border-color); outline:none; font-size:14px; background: rgba(0,0,0,0.03);"><button id="swal-confirm-img-btn" style="background: var(--primary); color: white; border: none; padding: 0 15px; border-radius: 12px; font-weight: bold; cursor: pointer;">OK</button></div><div id="swal-img-preview-box" style="display:none; position:relative; margin-bottom: 15px;"><img id="swal-img-preview" src="" style="width: 100%; max-height: 300px; object-fit: cover; border-radius: 12px; border: 0.5px solid var(--border-color);"><div id="swal-remove-img" style="position: absolute; top: 10px; right: 10px; background: rgba(0,0,0,0.6); color: white; width: 30px; height: 30px; border-radius: 50%; display: flex; justify-content: center; align-items: center; cursor: pointer; font-size: 14px; font-weight: bold; backdrop-filter: blur(5px);">✕</div></div><div class="create-post-addons"><span>Thêm vào bài viết</span><div class="addon-icons"><svg id="swal-add-img-btn" width="26" height="26" viewBox="0 0 24 24" fill="#34c759"><path d="M4 6a2 2 0 012-2h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2V6zm4 5a2 2 0 100-4 2 2 0 000 4zm-2 7h12v-2l-4-4-3 3-2-2-3 3v2z"/></svg></div></div>`;
    const { value: formValues } = await Swal.fire({ title: groupId ? 'Tạo bài viết nhóm' : 'Tạo bài viết', html: htmlContent, showCancelButton: true, confirmButtonText: 'Đăng', cancelButtonText: 'Hủy', customClass: { popup: 'ios-create-post-popup', title: 'ios-create-post-title' }, didOpen: () => { const addImgBtn = document.getElementById('swal-add-img-btn'), removeImgBtn = document.getElementById('swal-remove-img'), previewBox = document.getElementById('swal-img-preview-box'), previewImg = document.getElementById('swal-img-preview'), imgInputContainer = document.getElementById('swal-img-input-container'), imgUrlInput = document.getElementById('swal-img-url-input'), confirmImgBtn = document.getElementById('swal-confirm-img-btn'); addImgBtn.onclick = () => { imgInputContainer.style.display = imgInputContainer.style.display === 'none' ? 'flex' : 'none'; if(imgInputContainer.style.display === 'flex') imgUrlInput.focus(); }; confirmImgBtn.onclick = () => { const url = imgUrlInput.value.trim(); if (url !== '') { postImageUrlTemp = url; previewImg.src = postImageUrlTemp; previewBox.style.display = 'block'; imgInputContainer.style.display = 'none'; imgUrlInput.value = ''; } }; removeImgBtn.onclick = () => { postImageUrlTemp = ''; previewImg.src = ''; previewBox.style.display = 'none'; }; }, preConfirm: () => { const text = document.getElementById('swal-post-input').value.trim(); const privacy = groupId ? 'group' : document.getElementById('swal-post-privacy').value; if (!text && !postImageUrlTemp) { Swal.showValidationMessage('Vui lòng nhập nội dung!'); return false; } return { text: text, imageUrl: postImageUrlTemp, privacy: privacy }; } });
    if (formValues) {
        Swal.fire({title: 'Đang đăng...', didOpen:()=>Swal.showLoading()});
        try { const postData = { userId: currentUser.uid, authorName: currentUser.displayName, authorAvatar: myUserData.avatarUrl || null, content: formValues.text, imageUrl: formValues.imageUrl, privacy: formValues.privacy, timestamp: serverTimestamp(), likedBy: [], comments: [] }; if (groupId) { postData.groupId = groupId; await addDoc(collection(db, "group_posts"), postData); } else { await addDoc(collection(db, "posts"), postData); } Swal.close(); showToast("Đã đăng bài!"); } catch (error) { Swal.fire('Lỗi', 'Không thể đăng bài', 'error'); }
    }
};

window.createNewGroup = async () => {
    const { value: formValues } = await Swal.fire({
        title: 'Tạo nhóm mới',
        html: `
            <div style="display:flex; flex-direction:column; gap:14px; margin-top: 15px; text-align:left;">
                <input id="swal-g-name" class="ios-input" placeholder="Tên nhóm (bắt buộc)">
                <input id="swal-g-desc" class="ios-input" placeholder="Mô tả nhóm">
                <input id="swal-g-cover" class="ios-input" placeholder="Link ảnh bìa (tùy chọn)">
                <select id="swal-g-privacy" class="ios-input" style="cursor:pointer;">
                    <option value="public">🌐 Nhóm Công khai</option>
                    <option value="private">🔒 Nhóm Riêng tư</option>
                </select>
            </div>
        `,
        focusConfirm: false, showCancelButton: true, confirmButtonText: 'Tạo nhóm', cancelButtonText: 'Hủy',
        customClass: { popup: 'ios-create-post-popup', title: 'ios-create-post-title' },
        preConfirm: () => {
            const name = document.getElementById('swal-g-name').value.trim();
            if (!name) { Swal.showValidationMessage('Vui lòng nhập tên nhóm'); return false; }
            return { name: name, desc: document.getElementById('swal-g-desc').value.trim(), coverUrl: document.getElementById('swal-g-cover').value.trim(), privacy: document.getElementById('swal-g-privacy').value }
        }
    });
    if (formValues) {
        Swal.fire({title: 'Đang tạo...', didOpen:()=>Swal.showLoading()});
        try {
            await addDoc(collection(db, "groups"), { name: formValues.name, description: formValues.desc, privacy: formValues.privacy, coverUrl: formValues.coverUrl || 'https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=800&q=80', adminId: currentUser.uid, members: [currentUser.uid], timestamp: serverTimestamp() });
            Swal.close(); showToast('Đã tạo nhóm thành công!');
        } catch(e) { Swal.fire('Lỗi', e.message, 'error'); }
    }
};

function renderGroupsSidebar() {
    const myGrid = document.getElementById('my-groups-grid'); const discoverGrid = document.getElementById('discover-groups-grid'); const feedLeftGroups = document.getElementById('feed-left-joined-groups'); 
    let myHTML = '', disHTML = '', feedHtml = '<div style="font-size:13px; font-weight:600; color:var(--text-muted); margin: 0 0 8px 12px; text-transform:uppercase;">Nhóm của bạn</div>';
    allGroups.forEach(g => {
        const isMember = g.members && g.members.includes(currentUser.uid); const isPending = g.pendingMembers && g.pendingMembers.includes(currentUser.uid);
        const gPrivacy = g.privacy || 'public'; // CHỐNG LỖI HIỂN THỊ ICON
        const privacyText = gPrivacy === 'private' ? '🔒 Nhóm Kín' : '🌐 Nhóm Công khai'; const groupTick = isVIP(g.adminId) ? verifyIcon : '';
        const cardHtml = `<div class="g-card" onclick="openGroupDetail('${g.id}')"><div class="g-card-cover" style="background-image:url('${g.coverUrl}')"></div><div class="g-card-info"><div><div style="font-size:18px; font-weight:700; color:var(--text-main); display:flex; align-items:center;">${g.name} ${groupTick}</div><div style="font-size:13px; color:var(--text-muted); margin-top:4px;">${privacyText} • ${g.members?.length || 1} thành viên</div></div><button class="${isMember || isPending ? 'btn-sub' : 'btn-main'}" style="width:100%;">${isMember ? 'Truy cập' : (isPending ? '⏳ Đang chờ duyệt' : 'Tham gia nhóm')}</button></div></div>`;
        if (isMember) { myHTML += cardHtml; feedHtml += `<div class="menu-item" onclick="switchView('groups', '${g.id}')"><div class="avatar" style="width:36px; height:36px; border-radius:8px; background-image:url('${g.coverUrl}')"></div><span style="font-size:15px; font-weight:600; flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${g.name}</span></div>`; } else { disHTML += cardHtml; }
    });
    if(myGrid) myGrid.innerHTML = myHTML || '<div style="padding:20px; color:var(--text-muted);">Bạn chưa tham gia nhóm nào.</div>';
    if(discoverGrid) discoverGrid.innerHTML = disHTML || '<div style="padding:20px; color:var(--text-muted);">Không có gợi ý nhóm mới.</div>';
    if(feedLeftGroups) feedLeftGroups.innerHTML = feedHtml.includes('menu-item') ? feedHtml : '';
}

window.openGroupDetail = (groupId) => {
    const group = allGroups.find(g => g.id === groupId); if(!group) return; currentViewingGroup = group;
    document.getElementById('groups-list-screen').style.display = 'none'; document.getElementById('single-group-screen').style.display = 'flex';
    const isAdmin = group.adminId === currentUser.uid; const isMember = group.members && group.members.includes(currentUser.uid); const isPending = group.pendingMembers && group.pendingMembers.includes(currentUser.uid);
    const gPrivacy = group.privacy || 'public'; // FIX LỖI PUBLIC/PRIVATE MISMATCH
    const privacyText = gPrivacy === 'private' ? 'Nhóm Kín' : 'Nhóm Công khai'; const privacyIcon = gPrivacy === 'private' ? '🔒' : '🌐';
    
    let actionBtn = '';
    if (isAdmin) actionBtn = `<button class="btn-sub" onclick="groupAction('${group.id}', 'leave')">Rời nhóm</button>`;
    else if (isMember) actionBtn = `<button class="btn-sub" onclick="groupAction('${group.id}', 'leave')">Đang tham gia</button>`;
    else if (isPending) actionBtn = `<button class="btn-sub" onclick="groupAction('${group.id}', 'cancel_request')">⏳ Hủy yêu cầu</button>`;
    else actionBtn = `<button class="btn-main" onclick="groupAction('${group.id}', 'join')">+ Tham gia nhóm</button>`;
    const pendingCount = group.pendingMembers ? group.pendingMembers.length : 0;

    let html = `<div class="fb-group-header-wrapper"><button class="btn-sub" style="position:absolute; top:20px; left:20px; z-index:100; border-radius:50%; width:40px; height:40px;" onclick="closeGroupDetail()">❮</button><div class="fb-group-cover" style="background-image: url('${group.coverUrl}');" onclick="viewFullImage('${group.coverUrl}')"></div><div class="fb-group-info-bar"><div><h1 style="font-size: 32px; font-weight:800; display:flex; align-items:center; letter-spacing:-1px;">${group.name} ${isVIP(group.adminId) ? verifyIcon : ''}</h1><div style="color:var(--text-muted); font-size:15px; font-weight:600; margin-top:5px;">${privacyIcon} ${privacyText} • ${group.members?.length || 1} thành viên</div></div><div style="display:flex; gap:10px;"><button class="btn-sub" onclick="sharePost('${group.id}', 'group_posts')">↗ Chia sẻ</button>${actionBtn}</div></div><div class="fb-group-tabs"><div class="fb-g-tab active" id="g-tab-btn-feed" onclick="switchGroupTab('feed')">Thảo luận</div><div class="fb-g-tab" id="g-tab-btn-about" onclick="switchGroupTab('about')">Giới thiệu</div>${isAdmin ? `<div class="fb-g-tab" id="g-tab-btn-requests" onclick="switchGroupTab('requests')">Yêu cầu tham gia ${pendingCount > 0 ? `<span style="background:var(--danger); color:white; border-radius:10px; padding:2px 6px; font-size:12px;">${pendingCount}</span>` : ''}</div>` : ''}</div></div><div class="fb-group-body"><div id="g-content-feed">`;

    // FIX CHUẨN: NGƯỜI LẠ KHÔNG THẤY BÀI TRONG NHÓM KÍN
    if (isMember || gPrivacy === 'public') {
        if (isMember) { html += `<div class="card create-post" onclick="openPostModal('${group.id}')"><div class="avatar" style="background-image:url('${getAvatar(currentUser.displayName, myUserData.avatarUrl)}')"></div><div class="create-input">Bạn đang nghĩ gì?</div></div>`; }
        html += `<div id="group-posts-container"><div style="text-align:center; padding:20px;">Đang tải bài viết...</div></div>`; setTimeout(() => loadGroupPosts(group.id), 50);
    } else {
        html += `<div class="card" style="padding:60px 20px; text-align:center;"><div style="font-size:50px; margin-bottom:15px;">🔒</div><h2 style="margin-bottom:10px;">Đây là Nhóm Kín</h2><div style="color:var(--text-muted); max-width:400px; margin:0 auto;">Nội dung của nhóm này chỉ dành cho thành viên. Hãy gửi yêu cầu tham gia để cùng thảo luận.</div></div>`;
    }

    html += `</div><div id="g-content-about" style="display:none;" class="card"><div style="padding:20px;"><h3 style="margin-bottom:10px;">Thông tin về nhóm</h3><p style="color:var(--text-main); line-height:1.6;">${group.description || 'Không có mô tả cho nhóm này.'}</p></div></div><div id="g-content-requests" style="display:none;" class="card"><div style="padding:20px;"><h3 style="margin-bottom:15px;">Yêu cầu đang chờ duyệt (${pendingCount})</h3><div id="group-pending-list"></div></div></div></div>`;
    document.getElementById('single-group-screen').innerHTML = html; if (isAdmin) renderPendingMembers(group);
};

window.groupAction = async (groupId, action) => {
    const groupRef = doc(db, "groups", groupId); const g = allGroups.find(x => x.id === groupId); if(!g) return;
    try {
        if (action === 'join') { 
            const gPrivacy = g.privacy || 'public';
            if (gPrivacy === 'public') { await updateDoc(groupRef, { members: arrayUnion(currentUser.uid) }); showToast("Chào mừng bạn gia nhập nhóm!"); } 
            else { await updateDoc(groupRef, { pendingMembers: arrayUnion(currentUser.uid) }); showToast("Đã gửi yêu cầu. Hãy chờ Admin duyệt nhé!"); } 
        } 
        else if (action === 'cancel_request') { await updateDoc(groupRef, { pendingMembers: arrayRemove(currentUser.uid) }); showToast("Đã hủy yêu cầu tham gia."); }
        else if (action === 'leave') { const res = await Swal.fire({ title: 'Rời nhóm?', text: 'Bạn sẽ không còn thấy bài viết từ nhóm này nữa.', icon: 'warning', showCancelButton: true }); if(res.isConfirmed) { await updateDoc(groupRef, { members: arrayRemove(currentUser.uid) }); showToast("Đã rời nhóm."); closeGroupDetail(); } return; }
        setTimeout(() => openGroupDetail(groupId), 300);
    } catch (e) { console.error(e); }
};

window.processMemberRequest = async (groupId, uid, action) => {
    const groupRef = doc(db, "groups", groupId);
    try {
        if (action === 'approve') { await updateDoc(groupRef, { members: arrayUnion(uid), pendingMembers: arrayRemove(uid) }); showToast("Đã phê duyệt thành viên!"); } 
        else { await updateDoc(groupRef, { pendingMembers: arrayRemove(uid) }); showToast("Đã từ chối yêu cầu."); }
        setTimeout(() => openGroupDetail(groupId), 300);
    } catch(e) { console.error(e); }
};

async function renderPendingMembers(group) {
    const box = document.getElementById('group-pending-list');
    if (!group.pendingMembers || group.pendingMembers.length === 0) { box.innerHTML = '<div style="color:var(--text-muted); text-align:center;">Không có yêu cầu nào.</div>'; return; }
    let html = '';
    for (let uid of group.pendingMembers) {
        const u = allUsers.find(x => x.id === uid);
        if (u) html += `<div class="member-request-item"><div style="display:flex; align-items:center; gap:12px;"><div class="avatar" style="background-image:url('${getAvatar(u.displayName, u.avatarUrl)}')"></div><div style="font-weight:600;">${u.displayName} ${isVIP(u.id) ? verifyIcon : ''}</div></div><div style="display:flex; gap:8px;"><button class="btn-main" onclick="processMemberRequest('${group.id}', '${u.id}', 'approve')">Duyệt</button><button class="btn-sub" onclick="processMemberRequest('${group.id}', '${u.id}', 'reject')">Xóa</button></div></div>`;
    }
    box.innerHTML = html;
}

window.closeGroupDetail = () => { document.getElementById('single-group-screen').style.display = 'none'; document.getElementById('groups-list-screen').style.display = 'block'; currentViewingGroup = null; if(currentGroupPostsUnsubscribe) currentGroupPostsUnsubscribe(); };
window.switchGroupTab = (tabName) => { ['feed', 'about', 'requests'].forEach(t => { const content = document.getElementById(`g-content-${t}`); const btn = document.getElementById(`g-tab-btn-${t}`); if(content) content.style.display = t === tabName ? 'block' : 'none'; if(btn) btn.classList.toggle('active', t === tabName); }); };

function loadGroupPosts(groupId) {
    if(currentGroupPostsUnsubscribe) currentGroupPostsUnsubscribe();
    currentGroupPostsUnsubscribe = onSnapshot(query(collection(db, "group_posts"), where("groupId", "==", groupId), orderBy("timestamp", "desc")), (snap) => {
        const box = document.getElementById('group-posts-container'); if(!box) return;
        box.innerHTML = ""; let has = false;
        snap.forEach(d => { has = true; box.insertAdjacentHTML('beforeend', generatePostHTML(d.id, d.data(), d.data().likedBy?.includes(currentUser.uid), 'group_posts')); });
        if (!has) box.innerHTML = `<div class="card" style="padding:40px; text-align:center; color:var(--text-muted);">Nhóm chưa có bài viết nào. Hãy là người đầu tiên!</div>`;
    });
}

// === CHAT LOGIC ===
window.toggleMessenger = () => { document.getElementById('messenger-panel').classList.toggle('open'); renderMessengerList(); };
// Gắn chấm xanh vào Danh sách liên hệ (Bên phải Bảng tin)
function renderFeedContacts() { 
    let html = ''; 
    allUsers.forEach(u => { 
        if(getFriendStatus(u.id).status === 'friends') {
            // Kiểm tra xem bạn bè có online không
            const isOnline = u.status === 'online';
            const statusHtml = isOnline ? `<div style="position:absolute; bottom:-2px; right:-2px; width:13px; height:13px; background:#34c759; border-radius:50%; border:2.5px solid var(--bg-color);"></div>` : '';
            
            html += `<div class="menu-item" onclick="openChat('${u.id}', '${u.displayName.replace(/'/g, "\\'")}', '${getAvatar(u.displayName, u.avatarUrl)}')">
                <div style="position:relative; width:36px; height:36px; flex-shrink:0;">
                    <div class="avatar" style="width:100%; height:100%; background-image:url('${getAvatar(u.displayName, u.avatarUrl)}')"></div>
                    ${statusHtml}
                </div>
                ${u.displayName}
            </div>`;
        } 
    }); 
    document.getElementById('feed-contacts-list').innerHTML = html || '<div style="color:var(--text-muted); padding-left:12px;">Trống</div>'; 
}

// Gắn chấm xanh vào Bảng Tin nhắn (Messenger)
function renderMessengerList() { 
    let html = ''; 
    allUsers.forEach(u => { 
        if(getFriendStatus(u.id).status === 'friends') {
            const chatId = currentUser.uid < u.id ? `${currentUser.uid}_${u.id}` : `${u.id}_${currentUser.uid}`;
            const isUnread = unreadChats[chatId];
            const unreadDot = isUnread ? `<div style="width:12px; height:12px; background:var(--danger); border-radius:50%; margin-left:auto; box-shadow: 0 0 8px rgba(255,59,48,0.5);"></div>` : '';
            const nameStyle = isUnread ? `font-weight:800; color:var(--text-main);` : `font-weight:600; color:var(--text-muted);`;
            
            // Kiểm tra xem bạn bè có online không
            const isOnline = u.status === 'online';
            const statusHtml = isOnline ? `<div style="position:absolute; bottom:-2px; right:-2px; width:14px; height:14px; background:#34c759; border-radius:50%; border:2.5px solid var(--glass-bg);"></div>` : '';

            html += `<div class="msg-contact" onclick="openChat('${u.id}', '${u.displayName.replace(/'/g, "\\'")}', '${getAvatar(u.displayName, u.avatarUrl)}')">
                <div style="position:relative; width:42px; height:42px; flex-shrink:0;">
                    <div class="avatar" style="width:100%; height:100%; background-image:url('${getAvatar(u.displayName, u.avatarUrl)}')"></div>
                    ${statusHtml}
                </div>
                <div style="${nameStyle} font-size:16px;">${u.displayName}</div>
                ${unreadDot}
            </div>`;
        } 
    }); 
    document.getElementById('messenger-list').innerHTML = html || '<div style="padding:20px; text-align:center; color:var(--text-muted);">Trống</div>'; 
}
window.openChat = (uid, name, avatar) => {
    const chatWin = document.getElementById('chat-window'); chatWin.style.display = 'flex';
    document.getElementById('chat-friend-name').innerText = name; document.getElementById('chat-friend-avatar').style.backgroundImage = `url('${avatar}')`;
    const chatId = currentUser.uid < uid ? `${currentUser.uid}_${uid}` : `${uid}_${currentUser.uid}`;
    document.getElementById('chat-send-btn').dataset.chatid = chatId; document.getElementById('chat-input').dataset.chatid = chatId;
    setDoc(doc(db, "chats", chatId), { users: [currentUser.uid, uid] }, { merge: true });
    // THÊM DÒNG NÀY: Khi mở chat lên thì tự động đánh dấu là Đã xem
    updateDoc(doc(db, "chats", chatId), { isRead: true });

    onSnapshot(doc(db, "chats", chatId), (docSnap) => {
        if (docSnap.exists()) {
            const chatData = docSnap.data(); const msgBox = document.getElementById('chat-messages');
            const themeColor = chatData.theme || '#007AFF'; const isLightColor = getContrastColor(themeColor);
            chatWin.style.setProperty('--chat-primary', themeColor); chatWin.style.setProperty('--chat-text-on-primary', isLightColor ? '#000000' : '#ffffff'); chatWin.style.setProperty('--chat-safe-text', isLightColor ? '#007AFF' : themeColor);
            if (chatData.wallpaper) { msgBox.style.backgroundImage = `linear-gradient(rgba(255,255,255,0.4), rgba(255,255,255,0.4)), url('${chatData.wallpaper}')`; } else { msgBox.style.backgroundImage = 'none'; }
        }
    });

    if (currentChatUnsubscribe) currentChatUnsubscribe();
    currentChatUnsubscribe = onSnapshot(query(collection(db, "chats", chatId, "messages"), orderBy("timestamp", "asc")), (snap) => {
        const box = document.getElementById('chat-messages'); box.innerHTML = '';
        snap.forEach(d => {
            const msg = d.data(); const msgId = d.id; const isMine = msg.sender === currentUser.uid;
            if (msg.deletedFor && msg.deletedFor.includes(currentUser.uid)) return;
            
            let replyHtml = msg.replyTo ? `<div class="msg-reply-block"><strong>${msg.replyTo.name}</strong>${msg.replyTo.text}</div>` : '';
            let msgText = msg.isUnsent ? `<span style="font-style:italic; opacity:0.7;">Tin nhắn bị thu hồi</span>` : `<span>${formatLinks(msg.text)}</span>`;
            
            // CLICK VÀO BONG BÓNG SẼ MỞ BẢNG TÙY CHỌN
            let bubbleHtml = `<div class="bubble ${msg.isUnsent ? 'bubble-unsent' : (isMine ? 'bubble-mine' : 'bubble-theirs')}" ${!msg.isUnsent ? `onclick="openMessageOptions('${chatId}', '${msgId}', ${isMine}, '${msg.text.replace(/'/g, "\\'")}', '${isMine ? 'Bạn' : name}')" style="cursor:pointer;"` : ''}>${!msg.isUnsent ? replyHtml : ''}${msgText}</div>`;
            
            box.insertAdjacentHTML('beforeend', `<div class="msg-wrapper"><div class="msg-row ${isMine ? 'mine' : 'theirs'}">${bubbleHtml}</div></div>`);
        });
        setTimeout(() => box.scrollTop = box.scrollHeight, 50);
    });
};

window.closeChat = () => { document.getElementById('chat-window').style.display='none'; cancelReply(); };
window.triggerReply = (id, name, text) => { currentReplyTo = { id, name, text }; document.getElementById('reply-banner-name').innerText = `Trả lời ${name}`; document.getElementById('reply-banner-text').innerText = text; document.getElementById('reply-banner').classList.add('active'); document.getElementById('chat-input').focus(); };
window.cancelReply = () => { currentReplyTo = null; document.getElementById('reply-banner').classList.remove('active'); };

window.sendMessage = async () => {
    const inputEl = document.getElementById('chat-input'); const text = inputEl.value.trim(); const chatId = inputEl.dataset.chatid;
    if (text && chatId) {
        const data = { sender: currentUser.uid, text: text, timestamp: serverTimestamp(), edited: false, isUnsent: false };
        if (currentReplyTo) { data.replyTo = { id: currentReplyTo.id, name: currentReplyTo.name, text: currentReplyTo.text }; }
        inputEl.value = ''; cancelReply(); 
        
        // 1. Lưu tin nhắn vào collection messages
        await addDoc(collection(db, "chats", chatId, "messages"), data);
        
        // 2. Cập nhật trạng thái "Chưa đọc" cho đoạn chat
        await setDoc(doc(db, "chats", chatId), { 
            lastMessage: text, 
            lastSender: currentUser.uid, 
            isRead: false, // <-- Cờ báo hiệu có tin nhắn mới
            lastUpdate: serverTimestamp()
        }, { merge: true });
    }
};

window.openChatSettings = async () => {
    const chatId = document.getElementById('chat-send-btn').dataset.chatid;
    Swal.fire({title: 'Đang tải...', didOpen: () => Swal.showLoading()});
    const chatSnap = await getDoc(doc(db, "chats", chatId)); Swal.close();
    let currentTheme = '#007AFF'; let currentWallpaper = '';
    if (chatSnap.exists()) { const data = chatSnap.data(); currentTheme = data.theme || '#007AFF'; currentWallpaper = data.wallpaper || ''; }

    const { value: val } = await Swal.fire({ 
        title: 'Tùy chỉnh đoạn chat', 
        html: `<div style="display:flex; flex-direction:column; gap:16px; margin-top: 15px; text-align:left;"><div><label style="font-weight:600; font-size:14px; color:var(--text-muted); display:block; margin-bottom:8px;">Màu chủ đạo (Theme):</label><div style="border-radius:14px; overflow:hidden; border:1.5px solid rgba(0,0,0,0.1); height:50px; position:relative;"><input type="color" id="swal-theme-hex" style="position:absolute; top:-10px; left:-10px; width:120%; height:150%; border:none; padding:0; cursor:pointer;" value="${currentTheme}"></div></div><div><label style="font-weight:600; font-size:14px; color:var(--text-muted); display:block; margin-bottom:8px;">Link ảnh nền (Xóa trắng để dùng mặc định):</label><input type="text" id="swal-wallpaper-url" class="ios-input" placeholder="Dán link ảnh nền..." value="${currentWallpaper}"></div></div>`, 
        showCancelButton: true, confirmButtonText: 'Lưu thay đổi', cancelButtonText: 'Hủy', customClass: { popup: 'ios-create-post-popup', title: 'ios-create-post-title' },
        preConfirm: () => ({ theme: document.getElementById('swal-theme-hex').value, wallpaper: document.getElementById('swal-wallpaper-url').value.trim() }) 
    });
    if (val) { Swal.fire({title: 'Đang lưu...', didOpen: () => Swal.showLoading()}); await updateDoc(doc(db, "chats", chatId), val); Swal.close(); }
};

window.deleteMessageModal = async (chatId, msgId) => {
    const res = await Swal.fire({ title: 'Xóa?', showDenyButton: true, confirmButtonText: 'Thu hồi', denyButtonText: 'Xóa phía tôi' });
    if(res.isConfirmed) await updateDoc(doc(db, "chats", chatId, "messages", msgId), { isUnsent: true });
    else if(res.isDenied) await updateDoc(doc(db, "chats", chatId, "messages", msgId), { deletedFor: arrayUnion(currentUser.uid) });
};

// === CỖ MÁY TÌM KIẾM THỜI GIAN THỰC & LỊCH SỬ ===
function initSearchLogic() {
    const searchInput = document.getElementById('global-search-input');
    const searchDropdown = document.getElementById('search-dropdown');
    
    // Tắt dropdown khi click ra ngoài
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.nav-left')) searchDropdown.style.display = 'none';
    });

    // Render lịch sử tìm kiếm từ LocalStorage
    const renderSearchHistory = () => {
        let history = JSON.parse(localStorage.getItem('cd_searchHistory') || '[]');
        if(history.length === 0) return '';
        let hHtml = '<div style="font-size:12px; font-weight:bold; color:var(--text-muted); margin-bottom:5px; padding-left:5px;">TÌM KIẾM GẦN ĐÂY</div>';
        history.forEach(h => {
            const icon = h.type === 'user' ? '👤' : '🛡️';
            hHtml += `<div class="search-item" onclick="handleSearchClick('${h.type}', '${h.id}', '${h.name.replace(/'/g, "\\'")}', '${h.avatar}')">
                <div class="avatar" style="background-image:url('${h.avatar}'); width:40px; height:40px; border-radius:${h.type === 'group' ? '8px' : '50%'}"></div>
                <div style="flex:1;">
                    <div style="font-weight:600; font-size:15px; color:var(--text-main);">${h.name}</div>
                    <div style="font-size:12px; color:var(--text-muted);">${icon} ${h.type === 'user' ? 'Người dùng' : 'Nhóm'}</div>
                </div>
            </div>`;
        });
        return hHtml;
    };

    // Hàm xử lý khi Click vào Kết quả
    window.handleSearchClick = (type, id, name, avatar) => {
        let history = JSON.parse(localStorage.getItem('cd_searchHistory') || '[]');
        history = history.filter(h => h.id !== id);
        history.unshift({ type, id, name, avatar });
        if(history.length > 6) history.pop(); // Lưu tối đa 6 kết quả gần nhất
        localStorage.setItem('cd_searchHistory', JSON.stringify(history));
        
        searchDropdown.style.display = 'none';
        searchInput.value = '';
        
        if (type === 'user') switchView('profile', id);
        else switchView('groups', id);
    };

    // Hiển thị Lịch sử khi vừa Click vào ô Search
    searchInput.addEventListener('focus', () => {
        if (!searchInput.value.trim()) {
            const h = renderSearchHistory();
            if (h) { searchDropdown.innerHTML = h; searchDropdown.style.display = 'flex'; }
        }
    });

    // Thuật toán: Gõ đến đâu tìm đến đó
    searchInput.addEventListener('input', (e) => {
        const q = e.target.value.trim().toLowerCase();
        if (!q) {
            const h = renderSearchHistory();
            if (h) { searchDropdown.innerHTML = h; searchDropdown.style.display = 'flex'; }
            else { searchDropdown.style.display = 'none'; }
            return;
        }

        // Tìm User (Dựa trên Tên HOẶC ID 10 số)
        let uRes = allUsers.filter(u => u.id !== currentUser.uid && ((u.displayName||'').toLowerCase().includes(q) || (u.userCode && u.userCode.includes(q))));
        // Tìm Group (Dựa trên Tên)
        let gRes = allGroups.filter(g => (g.name||'').toLowerCase().includes(q));

        let html = '';
        if (uRes.length > 0) {
            html += '<div style="font-size:12px; font-weight:bold; color:var(--text-muted); margin:5px 0 5px 5px;">NGƯỜI DÙNG</div>';
            uRes.forEach(u => {
                const a = getAvatar(u.displayName, u.avatarUrl);
                html += `<div class="search-item" onclick="handleSearchClick('user', '${u.id}', '${u.displayName.replace(/'/g, "\\'")}', '${a}')">
                    <div class="avatar" style="background-image:url('${a}'); width:40px; height:40px;"></div>
                    <div>
                        <div style="font-weight:600; font-size:15px; color:var(--text-main);">${u.displayName}</div>
                        <div style="font-size:12px; color:var(--text-muted);">ID: ${u.userCode || 'Chưa cập nhật'}</div>
                    </div>
                </div>`;
            });
        }
        if (gRes.length > 0) {
            html += '<div style="font-size:12px; font-weight:bold; color:var(--text-muted); margin:10px 0 5px 5px;">NHÓM</div>';
            gRes.forEach(g => {
                html += `<div class="search-item" onclick="handleSearchClick('group', '${g.id}', '${g.name.replace(/'/g, "\\'")}', '${g.coverUrl}')">
                    <div class="avatar" style="background-image:url('${g.coverUrl}'); width:40px; height:40px; border-radius:8px;"></div>
                    <div>
                        <div style="font-weight:600; font-size:15px; color:var(--text-main);">${g.name}</div>
                        <div style="font-size:12px; color:var(--text-muted);">${g.privacy === 'private' ? '🔒 Kín' : '🌐 Công khai'} • ${g.members?.length||1} thành viên</div>
                    </div>
                </div>`;
            });
        }

        if (!html) html = '<div style="text-align:center; padding:20px; color:var(--text-muted);">Không tìm thấy kết quả nào</div>';
        searchDropdown.innerHTML = html;
        searchDropdown.style.display = 'flex';
    });
}

// HÀM MỞ BẢNG TÙY CHỌN TIN NHẮN (CHUẨN MOBILE APP)
// HÀM MỞ BẢNG TÙY CHỌN TIN NHẮN (ĐÃ FIX: ĐƯA RA GIỮA MÀN HÌNH)
window.openMessageOptions = (chatId, msgId, isMine, text, senderName) => {
    // Ép ô nhập liệu mất focus (bỏ nhấp nháy chuột) trước khi mở popup
    if (document.activeElement) {
        document.activeElement.blur();
    }

    let html = `<div style="display:flex; flex-direction:column; gap:12px; margin-top:10px;">`;
    
    // Nút Trả lời
    html += `<button class="btn-sub" style="width:100%; text-align:left; padding:15px 20px; font-size:16px; display:flex; gap:12px; align-items:center; border-radius:16px;" onclick="Swal.close(); setTimeout(() => triggerReply('${msgId}', '${senderName}', '${text}'), 300)"><span style="font-size:22px;">↩️</span> Trả lời tin nhắn này</button>`;
    
    // Nút Sửa / Xóa (Chỉ hiện nếu là tin nhắn của mình)
    if (isMine) {
        html += `<button class="btn-sub" style="width:100%; text-align:left; padding:15px 20px; font-size:16px; display:flex; gap:12px; align-items:center; border-radius:16px;" onclick="Swal.close(); setTimeout(() => editMessagePrompt('${chatId}', '${msgId}', '${text}'), 300)"><span style="font-size:22px;">✏️</span> Chỉnh sửa</button>`;
        
        html += `<button class="btn-danger" style="width:100%; text-align:left; padding:15px 20px; font-size:16px; display:flex; gap:12px; align-items:center; border-radius:16px; background:rgba(255,59,48,0.1);" onclick="Swal.close(); setTimeout(() => deleteMessageModal('${chatId}', '${msgId}'), 300)"><span style="font-size:22px;">🗑️</span> Thu hồi / Xóa</button>`;
    }
    html += `</div>`;

    Swal.fire({
        title: '',
        html: html,
        showConfirmButton: false,
        showCloseButton: true,
        // LUÔN LUÔN CĂN GIỮA MÀN HÌNH (Dù là máy tính hay điện thoại)
        position: 'center',
        // Dùng class popup bo góc cong chuẩn Apple
        customClass: { popup: 'ios-create-post-popup' },
        padding: '10px 20px 25px 20px',
        returnFocus: false,
        focusConfirm: false
    });
};

// HÀM CHỈNH SỬA TIN NHẮN TRỰC TIẾP
window.editMessagePrompt = async (chatId, msgId, oldText) => {
    const { value: newText } = await Swal.fire({ 
        title: 'Chỉnh sửa tin nhắn', 
        input: 'textarea', 
        inputValue: oldText, 
        showCancelButton: true, 
        confirmButtonText: 'Cập nhật',
        cancelButtonText: 'Hủy',
        customClass: { input: 'ios-textarea', popup: 'ios-create-post-popup' }
    });
    if (newText && newText.trim() !== oldText) { 
        await updateDoc(doc(db, "chats", chatId, "messages", msgId), { text: newText.trim(), edited: true }); 
    }
};

// === HỆ THỐNG TRẠNG THÁI ONLINE / OFFLINE ===
window.initPresenceLogic = () => {
    const userRef = doc(db, "users", currentUser.uid);
    
    // 1. Vừa mở App lên là báo Online ngay
    updateDoc(userRef, { status: 'online', lastActive: serverTimestamp() });

    // 2. Chuyển tab hoặc thu nhỏ trình duyệt -> Báo Offline. Mở lại tab -> Báo Online
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            updateDoc(userRef, { status: 'online', lastActive: serverTimestamp() });
        } else {
            updateDoc(userRef, { status: 'offline', lastActive: serverTimestamp() });
        }
    });

    // 3. Đóng hẳn tab hoặc tắt trình duyệt -> Báo Offline
    window.addEventListener('beforeunload', () => {
        updateDoc(userRef, { status: 'offline', lastActive: serverTimestamp() });
    });
};