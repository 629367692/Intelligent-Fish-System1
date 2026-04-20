(function () {
    const CONFIG = {
        wsUrl: `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}/ws_feed`,
        heartbeatInterval: 30000,
        reconnectBaseDelay: 1000,
        maxReconnectAttempts: 10,
        dataTimeoutMs: 15000
    };

    let socket = null;
    let isWsConnected = false;
    let hasReceivedRealData = false;
    let reconnectAttempts = 0;
    let reconnectTimer = null;
    let heartbeatTimer = null;
    let dataTimeoutTimer = null;

    let latestRealData = { depth: 25.0, turbidity: 30.0, tds: 250.0, ph: 7.2 };

    const loginPage = document.getElementById('loginPage');
    const mainApp = document.getElementById('mainApp');
    const loginBtn = document.getElementById('loginBtn');
    const logoutBtn = document.getElementById('logoutBtn');
    const tabControl = document.getElementById('tabControl');
    const tabWater = document.getElementById('tabWater');
    const tabFish = document.getElementById('tabFish');
    const controlPanel = document.getElementById('controlPanel');
    const waterPanel = document.getElementById('waterPanel');
    const fishPanel = document.getElementById('fishPanel');
    const lightSwitch = document.getElementById('lightSwitch');
    const waterAnalysisText = document.getElementById('waterAnalysisText');
    const wsStatusWrapper = document.getElementById('wsStatusWrapper');
    const wsStatusText = document.getElementById('wsStatusText');
    const manualReconnectBtn = document.getElementById('manualReconnectBtn');

    const abnormalList = document.getElementById('abnormalList');
    const abnormalDetailModal = document.getElementById('abnormalDetailModal');
    const closeDetailBtn = document.getElementById('closeDetailBtn');
    const closeFishDetailBtn = document.getElementById('closeFishDetailBtn');
    const waterQualityDetailModal = document.getElementById('waterQualityDetailModal');
    const closeWaterQualityDetailBtn = document.getElementById('closeWaterQualityDetailBtn');
    const notificationIcon = document.getElementById('notificationIcon');
    const notificationBadge = document.getElementById('notificationBadge');
    const notificationList = document.getElementById('notificationList');
    const notificationClose = document.getElementById('notificationClose');
    const notificationContent = document.getElementById('notificationContent');
    const notificationClear = document.getElementById('notificationClear');

    let abnormalRecords = [];
    let notifications = [];

    function autoReplaceTitles() {
        document.querySelectorAll('h1, h2, h3, h4, h5, h6, div, span').forEach(el => {
            if (el.childNodes.length) {
                el.childNodes.forEach(node => {
                    if (node.nodeType === 3 && node.nodeValue.includes('鱼群热力图')) {
                        node.nodeValue = node.nodeValue.replace(/鱼群热力图/g, '鱼群密度图');
                    }
                });
            }
        });
    }
    setTimeout(autoReplaceTitles, 100);

    function updateConnectionStatus(connected) {
        isWsConnected = connected;
        if (wsStatusWrapper) {
            wsStatusWrapper.className = connected ? 'status-online' : 'status-offline';
        }
        if (wsStatusText) {
            wsStatusText.textContent = connected ? '在线' : '离线';
        }
    }

    function resetDataTimeout() {
        if (dataTimeoutTimer) clearTimeout(dataTimeoutTimer);
        dataTimeoutTimer = setTimeout(() => {
            console.warn('⚠️ 超过15秒未收到数据，切换至模拟模式');
            hasReceivedRealData = false;
        }, CONFIG.dataTimeoutMs);
    }

    function initWebSocket() {
        if (socket && socket.readyState !== WebSocket.CLOSED) socket.close();
        try {
            socket = new WebSocket(CONFIG.wsUrl);
        } catch (e) {
            console.error('WebSocket 初始化失败:', e);
            scheduleReconnect();
            return;
        }

        socket.onopen = () => {
            updateConnectionStatus(true);
            reconnectAttempts = 0;
            if (reconnectTimer) clearTimeout(reconnectTimer);
            if (heartbeatTimer) clearInterval(heartbeatTimer);
            heartbeatTimer = setInterval(() => {
                if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'ping' }));
            }, CONFIG.heartbeatInterval);
            showToast('已成功连接至本地控制服务器', '#8de05a');
        };

        socket.onmessage = (event) => {
            try {
                const msg = JSON.parse(event.data);
                if (msg.type === 'pong') return;
                if (msg.type === 'sensor_update') {
                    hasReceivedRealData = true;
                    resetDataTimeout();
                    latestRealData = msg.data;
                }
                if (msg.type === 'ai_fish_result') addFishRecognition(msg.data.fishName, msg.data.confidence);
                if (msg.type === 'control_ack') console.log(`指令应答: ${msg.command} -> ${msg.status}`);
            } catch (err) { console.error('WS消息解析失败:', err.message); }
        };

        socket.onclose = () => {
            updateConnectionStatus(false);
            hasReceivedRealData = false;
            if (heartbeatTimer) clearInterval(heartbeatTimer);
            scheduleReconnect();
        };

        socket.onerror = () => updateConnectionStatus(false);
    }

    function scheduleReconnect() {
        if (reconnectAttempts >= CONFIG.maxReconnectAttempts) return;
        const delay = Math.min(CONFIG.reconnectBaseDelay * Math.pow(2, reconnectAttempts), 30000);
        if (reconnectTimer) clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(() => {
            reconnectAttempts++;
            initWebSocket();
        }, delay);
    }

    manualReconnectBtn.addEventListener('click', () => {
        showToast('手动尝试重连...', '#a0d0e6');
        initWebSocket();
    });

    function showToast(text, color) {
        const warningBar = document.getElementById('warningBar');
        const warningMessage = document.getElementById('warningMessage');
        if (warningBar) {
            warningBar.style.background = `linear-gradient(90deg, ${color}, #08202c)`;
            warningMessage.textContent = text;
            warningBar.style.display = 'block';
            setTimeout(() => warningBar.style.display = 'none', 3000);
        }
    }

    function sendControlCmd(cmdStr) {
        if (isWsConnected && socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'control', command: cmdStr }));
        } else {
            console.log(`[模拟模式] 触发控制指令: ${cmdStr}`);
        }
    }

    if (lightSwitch) {
        lightSwitch.addEventListener('change', function () { sendControlCmd(this.checked ? 'light_on' : 'light_off'); });
    }


    // ===== 键盘与UI按键的联动配置 =====
    const keyMap = {
        'ArrowUp': 'btn-forward',
        'ArrowDown': 'btn-backward',
        'ArrowLeft': 'btn-left',
        'ArrowRight': 'btn-right',
        'u': 'btn-up', 'U': 'btn-up',
        'o': 'btn-down', 'O': 'btn-down'
    };

    const cmdMap = {
        'btn-forward': 'move_forward',
        'btn-backward': 'move_backward',
        'btn-left': 'move_left',
        'btn-right': 'move_right',
        'btn-up': 'move_up',
        'btn-down': 'move_down'
    };

    const pressedKeys = new Set(); // 防止长按时重复发送

    // 键盘按下事件
    document.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
            if (e.key === 'Enter' && loginPage.style.display !== 'none') {
                attemptLogin();
            }
            return;
        }

        if (loginPage.style.display !== 'none') return;

        const btnId = keyMap[e.key];
        if (btnId) {
            e.preventDefault(); // 阻止方向键导致页面滚动
            if (!pressedKeys.has(e.key)) {
                pressedKeys.add(e.key);
                const btn = document.getElementById(btnId);
                if (btn) {
                    btn.classList.add('pressed'); // 触发下陷动画
                    sendControlCmd(cmdMap[btnId]);
                }
            }
        }
    });

    // 键盘松开事件
    document.addEventListener('keyup', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        const btnId = keyMap[e.key];
        if (btnId) {
            pressedKeys.delete(e.key);
            const btn = document.getElementById(btnId);
            if (btn) {
                btn.classList.remove('pressed'); // 恢复弹起状态
            }
        }
    });

    // 鼠标点击事件绑定
    document.querySelectorAll('.key-btn-modern').forEach(btn => {
        btn.addEventListener('mousedown', () => {
            const btnId = btn.id;
            if (cmdMap[btnId]) {
                sendControlCmd(cmdMap[btnId]);
            }
        });
    });

    const statePills = document.querySelectorAll('.state-pill');
    statePills.forEach(pill => {
        pill.addEventListener('click', function () {
            statePills.forEach(p => p.classList.remove('active'));
            this.classList.add('active');

            const stateName = this.innerText.trim();
            let cmdStr = '';
            if (stateName === '巡航') cmdStr = 'set_cruise';
            else if (stateName === '避障') cmdStr = 'set_avoidance';
            else if (stateName === '充电') cmdStr = 'set_charge';
            else if (stateName === '待机') cmdStr = 'set_standby';

            if (cmdStr) {
                sendControlCmd(cmdStr);
                showToast(`已切换至【${stateName}】模式`, '#3fc3ff');
            }
        });
    });

    function attemptLogin(e) {
        if (e) e.preventDefault();
        const username = document.getElementById('username').value.trim();
        const password = document.getElementById('password').value.trim();
        const loginError = document.getElementById('loginError');

        loginError.style.display = 'none';

        if (username === 'operator' && password === '123456') {
            loginBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> 登录中...';
            loginBtn.disabled = true;

            setTimeout(() => {
                loginPage.style.display = 'none';
                mainApp.style.display = 'block';
                initWebSocket();
                initWaterData();
                renderTable();
                startWaterUpdates();
                initModal();
                initNotification();
                startFishRecognition();
                window.dispatchEvent(new Event('resize'));
            }, 800);
        } else {
            loginError.textContent = '用户名或密码错误';
            loginError.style.display = 'block';
            loginError.style.animation = 'shake 0.5s ease-in-out';
        }
    }

    loginBtn.addEventListener('click', attemptLogin);

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            stopWaterUpdates(); stopFishRecognition();
        } else if (mainApp.style.display !== 'none') {
            startWaterUpdates(); startFishRecognition();
        }
    });

    logoutBtn.addEventListener('click', function () {
        mainApp.style.display = 'none';
        loginPage.style.display = 'block';
        stopWaterUpdates();
        stopFishRecognition();
        if (socket) socket.close();
    });

    tabControl.addEventListener('click', function () {
        controlPanel.style.display = 'block'; waterPanel.style.display = 'none'; fishPanel.style.display = 'none';
        tabControl.classList.add('active'); tabWater.classList.remove('active'); tabFish.classList.remove('active');
    });

    tabWater.addEventListener('click', function () {
        controlPanel.style.display = 'none'; waterPanel.style.display = 'block'; fishPanel.style.display = 'none';
        tabWater.classList.add('active'); tabControl.classList.remove('active'); tabFish.classList.remove('active');
        if (!chartDepth) { initWaterCharts(); initWaterData(); refreshWaterUI(); }
        setTimeout(() => { if (chartDepth) chartDepth.resize(); chartTurbidity.resize(); chartTDS.resize(); chartPh.resize(); }, 100);
    });

    tabFish.addEventListener('click', function () {
        controlPanel.style.display = 'none'; waterPanel.style.display = 'none'; fishPanel.style.display = 'block';
        tabFish.classList.add('active'); tabControl.classList.remove('active'); tabWater.classList.remove('active');
        setTimeout(() => { if (fishPieChart) fishPieChart.resize(); if (fishHeatmap) fishHeatmap.resize(); }, 100);
    });

    function updateTime() {
        const now = new Date();
        document.getElementById('currentTime').textContent = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0') + '   ' + String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0') + ':' + String(now.getSeconds()).padStart(2, '0');
    }
    setInterval(updateTime, 1000);

    let waterTimer = null, paused = false;
    const MAX_POINTS = 15, MAX_TABLE_ROWS = 14, UPDATE_INTERVAL = 2800;
    let timeLabels = [], depthData = [], turbidityData = [], tdsData = [], phData = [], tableRecords = [];
    let chartDepth, chartTurbidity, chartTDS, chartPh;
    const currDepth = document.getElementById('currDepth'), currTurbidity = document.getElementById('currTurbidity'), currTDS = document.getElementById('currTDS'), currPh = document.getElementById('currPh');
    const historyBody = document.getElementById('historyTableBody'), pauseBtn = document.getElementById('pauseWaterBtn');

    function random(min, max, decimals = 1) { return Number((Math.random() * (max - min) + min).toFixed(decimals)); }
    function formatTime(date = new Date()) { return date.toLocaleTimeString('zh-CN', { hour12: false }); }

    function initWaterData() {
        timeLabels = []; depthData = []; turbidityData = []; tdsData = []; phData = []; tableRecords = [];
        const now = Date.now();
        for (let i = 0; i < MAX_POINTS; i++) {
            timeLabels.push(formatTime(new Date(now - (MAX_POINTS - 1 - i) * 3000)));
            depthData.push(random(25.0, 30.0, 1));
            turbidityData.push(random(20.0, 40.0, 1));
            tdsData.push(random(200.0, 300.0, 1));
            phData.push(random(7.0, 7.5, 2));
        }
        for (let i = MAX_POINTS - 1; i >= Math.max(0, MAX_POINTS - MAX_TABLE_ROWS); i--) {
            tableRecords.push({ time: timeLabels[i], depth: depthData[i], turbidity: turbidityData[i], tds: tdsData[i], ph: phData[i] });
        }
    }

    function renderTable() {
        let html = '';
        tableRecords.forEach(r => { html += `<tr><td class="timestamp">${r.time}</td><td>${r.depth.toFixed(1)}</td><td>${r.turbidity.toFixed(1)}</td><td>${r.tds.toFixed(1)}</td><td>${r.ph.toFixed(2)}</td></tr>`; });
        historyBody.innerHTML = html;
    }

    function updateCharts() {
        if (!chartDepth) return;
        chartDepth.setOption({ xAxis: { data: timeLabels }, series: [{ data: depthData }] });
        chartTurbidity.setOption({ xAxis: { data: timeLabels }, series: [{ data: turbidityData }] });
        chartTDS.setOption({ xAxis: { data: timeLabels }, series: [{ data: tdsData }] });
        chartPh.setOption({ xAxis: { data: timeLabels }, series: [{ data: phData }] });
    }

    function refreshWaterUI() {
        updateCharts(); renderTable();
        if (depthData.length) {
            currDepth.textContent = depthData[depthData.length - 1].toFixed(1);
            currTurbidity.textContent = turbidityData[turbidityData.length - 1].toFixed(1);
            currTDS.textContent = tdsData[tdsData.length - 1].toFixed(1);
            currPh.textContent = phData[phData.length - 1].toFixed(2);
            const depthValueEl = document.querySelector('.depth-value');
            if (depthValueEl) depthValueEl.textContent = currDepth.textContent;
        }
        updateHealthScore();
    }

    function addWaterDataPoint() {
        if (paused) return;
        let newDepth, newTurbidity, newTDS, newPh;

        if (hasReceivedRealData && isWsConnected) {
            newDepth = latestRealData.depth; newTurbidity = latestRealData.turbidity;
            newTDS = latestRealData.tds; newPh = latestRealData.ph;
        } else {
            const ld = depthData.length ? depthData[depthData.length - 1] : 25.0;
            const lTurb = turbidityData.length ? turbidityData[turbidityData.length - 1] : 30.0;
            const lTds = tdsData.length ? tdsData[tdsData.length - 1] : 250.0;
            const lPh = phData.length ? phData[phData.length - 1] : 7.2;

            newDepth = Math.max(5.0, Math.min(80.0, ld + random(-1.5, 1.5, 1)));
            newTurbidity = Math.max(0.0, Math.min(100.0, lTurb + random(-3.0, 3.0, 1)));
            newTDS = Math.max(50.0, Math.min(1000.0, lTds + random(-10.0, 10.0, 1)));
            newPh = Math.max(0.0, Math.min(14.0, lPh + random(-0.1, 0.1, 2)));
        }

        const nowTime = formatTime();
        timeLabels.push(nowTime); depthData.push(newDepth); turbidityData.push(newTurbidity); tdsData.push(newTDS); phData.push(newPh);
        if (timeLabels.length > MAX_POINTS) { timeLabels.shift(); depthData.shift(); turbidityData.shift(); tdsData.shift(); phData.shift(); }
        tableRecords.unshift({ time: nowTime, depth: newDepth, turbidity: newTurbidity, tds: newTDS, ph: newPh });
        if (tableRecords.length > MAX_TABLE_ROWS) tableRecords.pop();

        refreshWaterUI();
        updateWaterAnalysis();
    }

    function initWaterCharts() {
        if (chartDepth) return;
        chartDepth = echarts.init(document.getElementById('chartDepth'));
        chartTurbidity = echarts.init(document.getElementById('chartTurbidity'));
        chartTDS = echarts.init(document.getElementById('chartTDS'));
        chartPh = echarts.init(document.getElementById('chartPh'));
        const baseOption = { xAxis: { type: 'category', data: [], axisLabel: { fontSize: 9, rotate: 15, color: '#a0d0e6' } }, yAxis: { type: 'value', splitLine: { show: true, lineStyle: { color: 'rgba(160, 208, 230, 0.1)' } }, axisLabel: { color: '#b1def5' } }, grid: { left: '8%', right: '6%', top: 18, bottom: 20 }, tooltip: { trigger: 'axis' }, series: [{ type: 'line', smooth: true }] };
        chartDepth.setOption(baseOption); chartTurbidity.setOption({ ...baseOption, yAxis: { ...baseOption.yAxis, min: 0, max: 100 } }); chartTDS.setOption(baseOption); chartPh.setOption(baseOption);
        chartDepth.setOption({ series: [{ color: '#1f77b4' }] }); chartTurbidity.setOption({ series: [{ color: '#2ca02c' }] }); chartTDS.setOption({ series: [{ color: '#ff7f0e' }] }); chartPh.setOption({ series: [{ color: '#9467bd' }] });
    }

    function startWaterUpdates() { if (waterTimer) clearInterval(waterTimer); waterTimer = setInterval(addWaterDataPoint, UPDATE_INTERVAL); }
    function stopWaterUpdates() { if (waterTimer) clearInterval(waterTimer); }

    if (pauseBtn) {
        pauseBtn.addEventListener('click', function () {
            paused = !paused; pauseBtn.textContent = paused ? '▶️ 继续更新' : '⏸️ 暂停更新'; pauseBtn.classList.toggle('paused', paused);
        });
    }

    function updateHealthScore() {
        if (!depthData.length) return;
        const d = calculateDepthScore(depthData[depthData.length - 1]);
        const tur = calculateTurbidityScore(turbidityData[turbidityData.length - 1]);
        const tds = calculateTdsScore(tdsData[tdsData.length - 1]);
        const ph = calculatePhScore(phData[phData.length - 1]);
        const total = (d * 0.25 + tur * 0.3 + tds * 0.25 + ph * 0.2).toFixed(0);

        let level = '', color = '';
        if (total >= 90) { level = '优'; color = '#8de05a'; } else if (total >= 80) { level = '良'; color = '#5e8dff'; } else if (total >= 60) { level = '中'; color = '#ffaa5e'; } else { level = '差'; color = '#ff5e5e'; }

        const sc = document.getElementById('healthScore'), lvl = document.getElementById('healthLevel'), prog = document.getElementById('score-progress');
        if (sc) sc.textContent = total;
        if (lvl) lvl.textContent = level;
        if (prog) { prog.style.strokeDashoffset = 502.4 - (total / 100) * 502.4; prog.style.stroke = color; }
        updateAlerts();
    }

    function calculateDepthScore(depth) { if (depth >= 10 && depth <= 80) return 100; if (depth < 5 || depth > 100) return 0; if (depth < 10) return 50 + (depth - 5) * 10; return 100 - (depth - 80) * 2; }
    function calculateTurbidityScore(turbidity) { if (turbidity <= 10) return 100; if (turbidity > 50) return 0; return 100 - (turbidity - 10) * 2.5; }
    function calculateTdsScore(tds) { if (tds >= 100 && tds <= 500) return 100; if (tds < 50 || tds > 1000) return 0; if (tds < 100) return 50 + (tds - 50) * 1; return 100 - (tds - 500) * 0.2; }
    function calculatePhScore(ph) { if (ph >= 6.5 && ph <= 8.5) return 100; if (ph < 5.5 || ph > 9.5) return 0; if (ph < 6.5) return 50 + (ph - 5.5) * 50; return 100 - (ph - 8.5) * 50; }

    function updateAlerts() {
        const depth = depthData[depthData.length - 1]; const turbidity = turbidityData[turbidityData.length - 1];
        const tds = tdsData[tdsData.length - 1]; const ph = phData[phData.length - 1];

        updateAlertStatus('水深', depth >= 10 && depth <= 80, depth < 5 || depth > 100, depth.toFixed(1), '20~60cm');
        updateAlertStatus('浊度', turbidity <= 10, turbidity > 50, turbidity.toFixed(1), '≤10%');
        updateAlertStatus('TDS', tds >= 100 && tds <= 500, tds < 50 || tds > 1000, tds.toFixed(1), '≤500ppm');
        updateAlertStatus('pH', ph >= 6.5 && ph <= 8.5, ph < 5.5 || ph > 9.5, ph.toFixed(2), '6.5~8.5');
    }

    function updateAlertStatus(type, isNormal, isError, rawValue, threshold) {
        const alertItems = document.querySelectorAll('.alert-item');
        let targetItem = null;
        alertItems.forEach(item => { if (item.querySelector('.alert-title').textContent.includes(type)) targetItem = item; });
        if (!targetItem) return;

        targetItem.classList.remove('normal', 'warning', 'error');
        let alertClass = 'normal', iconClass = 'fa-check-circle', statusText = '正常', suggestion = '';

        let unit = '';
        if (type === '水深') unit = 'cm';
        if (type === '浊度') unit = '%';
        if (type === 'TDS') unit = 'ppm';

        switch (type) {
            case '水深': if (isError) { alertClass = 'error'; iconClass = 'fa-exclamation-circle'; statusText = '异常'; suggestion = '调整深度防触底'; } else if (!isNormal) { alertClass = 'warning'; iconClass = 'fa-exclamation-circle'; statusText = '偏高'; suggestion = '适当调整'; } else { suggestion = '状态良好'; } break;
            case '浊度': if (isError) { alertClass = 'error'; iconClass = 'fa-exclamation-circle'; statusText = '异常'; suggestion = '检查污染情况，适时换水'; } else if (!isNormal) { alertClass = 'warning'; iconClass = 'fa-exclamation-circle'; statusText = '偏高'; suggestion = '减少喂食量，开启过滤'; } else { suggestion = '状态良好'; } break;
            case 'TDS': if (isError) { alertClass = 'error'; iconClass = 'fa-exclamation-circle'; statusText = '异常'; suggestion = '立即换水'; } else if (!isNormal) { alertClass = 'warning'; iconClass = 'fa-exclamation-circle'; statusText = '偏高'; suggestion = '适量换水'; } else { suggestion = '状态良好'; } break;
            case 'pH': if (isError) { alertClass = 'error'; iconClass = 'fa-exclamation-circle'; statusText = '异常'; suggestion = '使用水质调节剂'; } else if (!isNormal) { alertClass = 'warning'; iconClass = 'fa-exclamation-circle'; statusText = '偏高'; suggestion = '适当调整pH值至6.5-8.5范围'; } else { suggestion = '状态良好'; } break;
        }

        targetItem.classList.add(alertClass);
        targetItem.querySelector('.alert-icon i').className = `fas ${iconClass}`;
        targetItem.querySelector('.alert-title').textContent = `${type}${statusText}`;
        targetItem.querySelector('.alert-desc').innerHTML = `标准: ${threshold} , 当前: ${rawValue}${unit} , 建议：${suggestion}`;

        if (isError || !isNormal) {
            abnormalRecords.unshift({ time: formatTime(), type, suggestion, healthScore: 75 });
            if (abnormalRecords.length > 20) abnormalRecords.pop();
            renderAbnormalRecords();

            // 【修改点】：传入更详细的数据用于详情展示
            const levelText = isError ? 'I级-严重' : 'II级-一般';
            addCardNotification(`${type}异常`, rawValue, threshold, type, levelText, suggestion);
        }
    }

    function renderAbnormalRecords() {
        if (!abnormalList) return;
        let html = '';
        abnormalRecords.forEach((record, index) => {
            html += `<tr class="abnormal-item" data-index="${index}"><td>${record.time}</td><td>${record.healthScore || '85'}</td></tr>`;
        });
        abnormalList.innerHTML = html;

        document.querySelectorAll('.abnormal-item').forEach(item => {
            item.addEventListener('click', function () {
                const index = this.getAttribute('data-index');
                const record = abnormalRecords[index];

                const depth = depthData[depthData.length - 1]?.toFixed(1) || '--';
                const turbidity = turbidityData[turbidityData.length - 1]?.toFixed(1) || '--';
                const tds = tdsData[tdsData.length - 1]?.toFixed(1) || '--';
                const ph = phData[phData.length - 1]?.toFixed(2) || '--';
                const score = record.healthScore || '85';
                const time = record.time;

                const contentHtml = `
                    <div style="color: #e0f0ff; font-size: 1rem; line-height: 2.2;">
                        <div style="display: flex; justify-content: space-between; border-bottom: 1px solid rgba(160, 208, 230, 0.1); padding-bottom: 0.5rem; margin-bottom: 0.5rem;">
                            <span style="font-weight: bold; width: 40%;">水深</span>
                            <span style="width: 60%; color: #a0d0e6;">${depth} 厘米</span>
                        </div>
                        <div style="display: flex; justify-content: space-between; border-bottom: 1px solid rgba(160, 208, 230, 0.1); padding-bottom: 0.5rem; margin-bottom: 0.5rem;">
                            <span style="font-weight: bold; width: 40%;">浊度</span>
                            <span style="width: 60%; color: #a0d0e6;">${turbidity} %</span>
                        </div>
                        <div style="display: flex; justify-content: space-between; border-bottom: 1px solid rgba(160, 208, 230, 0.1); padding-bottom: 0.5rem; margin-bottom: 0.5rem;">
                            <span style="font-weight: bold; width: 40%;">TDS</span>
                            <span style="width: 60%; color: #a0d0e6;">${tds} ppm</span>
                        </div>
                        <div style="display: flex; justify-content: space-between; border-bottom: 1px solid rgba(160, 208, 230, 0.1); padding-bottom: 0.5rem; margin-bottom: 0.5rem;">
                            <span style="font-weight: bold; width: 40%;">pH值</span>
                            <span style="width: 60%; color: #a0d0e6;">${ph}</span>
                        </div>
                        <div style="display: flex; justify-content: space-between; border-bottom: 1px solid rgba(160, 208, 230, 0.1); padding-bottom: 0.5rem; margin-bottom: 0.5rem;">
                            <span style="font-weight: bold; width: 40%;">水质健康分</span>
                            <span style="width: 60%; color: #a0d0e6;">${score}</span>
                        </div>
                        <div style="display: flex; justify-content: space-between; padding-bottom: 0.5rem; margin-bottom: 1.5rem;">
                            <span style="font-weight: bold; width: 40%;">记录时间</span>
                            <span style="width: 60%; color: #a0d0e6;">${time}</span>
                        </div>
                        <div style="text-align: center;">
                            <button style="background: #1d5f7d; border: 1px solid #3fc3ff; color: white; padding: 0.6rem 1.5rem; border-radius: 0.5rem; font-size: 1rem; cursor: pointer; transition: 0.2s;" onmouseover="this.style.background='#28799e'" onmouseout="this.style.background='#1d5f7d'" onclick="generateWaterHealthReport(${depth}, ${turbidity}, ${tds}, ${ph}, ${score}, '${time}')">
                                生成水质健康报告
                            </button>
                        </div>
                    </div>
                `;

                document.getElementById('waterQualityDetailContent').innerHTML = contentHtml;
                waterQualityDetailModal.style.display = 'block';
            });
        });
    }

    function initModal() {
        if (closeWaterQualityDetailBtn) closeWaterQualityDetailBtn.addEventListener('click', () => waterQualityDetailModal.style.display = 'none');
        if (closeDetailBtn) closeDetailBtn.addEventListener('click', () => abnormalDetailModal.style.display = 'none');
        if (closeFishDetailBtn) closeFishDetailBtn.addEventListener('click', () => { document.getElementById('fishDetailCard').style.display = 'none'; document.getElementById('overlay').style.display = 'none'; });
        if (document.getElementById('closeWaterHealthReport')) document.getElementById('closeWaterHealthReport').addEventListener('click', () => document.getElementById('waterHealthReportModal').style.display = 'none');
        document.getElementById('overlay').addEventListener('click', () => { document.getElementById('fishDetailCard').style.display = 'none'; document.getElementById('overlay').style.display = 'none'; });
    }

    function initNotification() {
        if (notificationIcon) notificationIcon.addEventListener('click', () => notificationList.style.display = notificationList.style.display === 'none' ? 'block' : 'none');
        if (notificationClose) notificationClose.addEventListener('click', () => notificationList.style.display = 'none');
        if (notificationClear) notificationClear.addEventListener('click', () => {
            notifications = [];
            renderNotificationList();
        });

        // 防止点击页面其他地方导致通知栏行为错乱
        document.addEventListener('click', function (e) {
            if (!notificationIcon.contains(e.target) && !notificationList.contains(e.target)) {
                notificationList.style.display = 'none';
            }
        });

        renderNotificationList();
    }

    // 生成水质健康报告
    window.generateWaterHealthReport = function (depth, turbidity, tds, ph, score, time) {
        // 分析水质指标
        const phStatus = ph >= 6.5 && ph <= 8.5 ? '正常，酸碱度适宜' : '异常，酸碱度不适宜';
        const turbidityStatus = turbidity < 20 ? '清澈，无污染风险' : (turbidity < 50 ? '轻微浑浊，污染风险低' : (turbidity < 70 ? '浑浊，污染风险中等' : '非常浑浊，污染风险高'));
        const tdsStatus = tds < 500 ? '合格，溶解物质正常' : '超标，溶解物质过多';
        const depthStatus = `水深 ${depth}cm，水体环境相对稳定`;

        // 综合评级
        let rating = '合格';
        let ratingMessage = '水质良好，适合饮用。';
        let analysis = '水体各项指标均在正常范围内，水质健康。';
        if (score < 60) {
            rating = '不合格';
            ratingMessage = '不合格 ⚠️ 不建议直接饮用。';
            analysis = '水体存在明显异常指标，可能存在污染或不适于人体接触、饮用，建议净化处理后再使用。';
        } else if (score < 80) {
            rating = '一般';
            ratingMessage = '一般 ⚠️ 建议煮沸后饮用。';
            analysis = '水体存在部分异常指标，建议适当处理后再使用。';
        }

        // 生成报告HTML
        const reportHtml = `
            <div class="report-section">
                <h4>基本信息</h4>
                <div class="report-item">检测时间: ${time}</div>
                <div class="report-item">水质健康分: ${score}分</div>
            </div>
            <div class="report-section">
                <h4>检测指标</h4>
                <div class="report-item ${ph >= 6.5 && ph <= 8.5 ? 'success' : 'danger'}">pH值: ${ph.toFixed(2)} - ${phStatus}。</div>
                <div class="report-item ${turbidity < 50 ? 'success' : (turbidity < 70 ? 'warning' : 'danger')}">浊度: ${turbidity.toFixed(1)}% - ${turbidityStatus}。</div>
                <div class="report-item ${tds < 500 ? 'success' : 'danger'}">TDS: ${tds.toFixed(1)}ppm - ${tdsStatus}。</div>
                <div class="report-item success">水深: ${depth.toFixed(1)}cm - ${depthStatus}。</div>
            </div>
            <div class="report-section">
                <h4>综合评级</h4>
                <div class="report-item ${score < 60 ? 'danger' : (score < 80 ? 'warning' : 'success')}">综合评级: ${ratingMessage}</div>
            </div>
            <div class="report-section">
                <h4>综合分析</h4>
                <div class="report-item">${analysis}</div>
            </div>
            <div class="report-section">
                <h4>建议</h4>
                <ul class="report-suggestions">
                    <li>定期检测水质，确保水质稳定。</li>
                    <li>根据水质情况，适时进行部分换水。</li>
                    <li>关注异常指标变化，及时采取调整措施。</li>
                </ul>
            </div>
        `;

        // 显示报告
        document.getElementById('waterHealthReportBody').innerHTML = reportHtml;
        document.getElementById('waterHealthReportModal').style.display = 'flex';
    }

    // 【修改点】：追加参数以便详情显示
    function addCardNotification(title, currentValue, standardValue, type = '', level = '', suggestion = '') {
        const timeStr = formatTime();
        const noticeObj = { id: Date.now(), title, currentValue, standardValue, type, level, suggestion, time: timeStr };
        notifications.unshift(noticeObj);

        if (notifications.length > 50) notifications.pop();
        renderNotificationList();
    }

    // 【修改点】：添加点击弹窗逻辑
    function renderNotificationList() {
        if (!notificationContent) return;

        if (notifications.length === 0) {
            notificationContent.innerHTML = '<div style="padding: 1.5rem; text-align: center; color: #6f8daa; font-size: 0.9rem;">暂无异常通知</div>';
            if (notificationBadge) notificationBadge.style.display = 'none';
            return;
        }

        if (notificationBadge) {
            notificationBadge.textContent = notifications.length > 99 ? '99+' : notifications.length;
            notificationBadge.style.display = 'block';
        }

        let html = '<div style="display:flex; flex-direction:column; gap: 10px; padding: 10px;">';
        notifications.forEach(item => {
            // 增加 class="notification-item" 和 data-id，并设置鼠标指针及过渡样式
            html += `
                <div class="notification-item" data-id="${item.id}" style="border: 1px solid #3fc3ff; border-radius: 6px; padding: 12px; background: rgba(30, 87, 112, 0.15); cursor: pointer; transition: background 0.2s;" onmouseover="this.style.background='rgba(30, 87, 112, 0.4)'" onmouseout="this.style.background='rgba(30, 87, 112, 0.15)'">
                    <div style="color: #ffffff; font-weight: bold; font-size: 1.05rem; margin-bottom: 8px;">${item.title}</div>
                    <div style="color: #a0d0e6; font-size: 0.9rem; margin-bottom: 6px;">当前值: ${item.currentValue}, 标准值: ${item.standardValue}</div>
                    <div style="color: #a0d0e6; font-size: 0.9rem;">${item.time}</div>
                </div>
            `;
        });
        html += '</div>';
        notificationContent.innerHTML = html;

        // 【新增点】：绑定点击通知弹出详情事件
        document.querySelectorAll('.notification-item').forEach(item => {
            item.addEventListener('click', function (e) {
                e.stopPropagation(); // 阻止冒泡，防止触发外层关闭事件
                const id = parseInt(this.getAttribute('data-id'));
                const notification = notifications.find(n => n.id === id);
                if (notification) {
                    showAbnormalDetail(notification);
                    notificationList.style.display = 'none'; // 点开详情后关闭通知列表
                }
            });
        });
    }

    // 【新增函数】：生成并显示异常详情弹窗
    function showAbnormalDetail(notification) {
        if (!abnormalDetailModal || !document.getElementById('abnormalDetailContent')) return;

        let unit = '';
        if (notification.type === '水深') unit = 'cm';
        if (notification.type === '浊度') unit = '%';
        if (notification.type === 'TDS') unit = 'ppm';

        const levelColor = notification.level.includes('I级') ? '#ff5e5e' : '#ffaa5e';

        const html = `
            <div style="color: #e0f0ff; font-size: 1rem; line-height: 2.2;">
                <div style="display: flex; justify-content: space-between; border-bottom: 1px solid rgba(160, 208, 230, 0.1); padding-bottom: 0.5rem; margin-bottom: 0.5rem;">
                    <span style="font-weight: bold; width: 30%;">异常项</span>
                    <span style="width: 70%; color: #a0d0e6;">${notification.type}${notification.type === 'pH' ? '值' : ''}</span>
                </div>
                <div style="display: flex; justify-content: space-between; border-bottom: 1px solid rgba(160, 208, 230, 0.1); padding-bottom: 0.5rem; margin-bottom: 0.5rem;">
                    <span style="font-weight: bold; width: 30%;">异常值</span>
                    <span style="width: 70%; color: #a0d0e6;">${notification.currentValue}${unit}</span>
                </div>
                <div style="display: flex; justify-content: space-between; border-bottom: 1px solid rgba(160, 208, 230, 0.1); padding-bottom: 0.5rem; margin-bottom: 0.5rem;">
                    <span style="font-weight: bold; width: 30%;">标准值</span>
                    <span style="width: 70%; color: #a0d0e6;">${notification.standardValue}</span>
                </div>
                <div style="display: flex; justify-content: space-between; border-bottom: 1px solid rgba(160, 208, 230, 0.1); padding-bottom: 0.5rem; margin-bottom: 0.5rem;">
                    <span style="font-weight: bold; width: 30%;">异常级别</span>
                    <span style="width: 70%; color: ${levelColor}; font-weight: bold;">${notification.level}</span>
                </div>
                <div style="display: flex; justify-content: space-between; border-bottom: 1px solid rgba(160, 208, 230, 0.1); padding-bottom: 0.5rem; margin-bottom: 0.5rem;">
                    <span style="font-weight: bold; width: 30%;">建议</span>
                    <span style="width: 70%; color: #a0d0e6;">${notification.suggestion}</span>
                </div>
                <div style="display: flex; justify-content: space-between; padding-bottom: 0.5rem; margin-bottom: 0.5rem;">
                    <span style="font-weight: bold; width: 30%;">记录时间</span>
                    <span style="width: 70%; color: #a0d0e6;">${notification.time}</span>
                </div>
            </div>
        `;

        document.getElementById('abnormalDetailContent').innerHTML = html;
        abnormalDetailModal.style.display = 'block';
    }

    const fishTypes = ['青鱼', '草鱼', '鲢鱼', '鳙鱼', '金鱼', '其他'];
    let fishHistory = [];
    let fishTimer = null;
    const fishPieChart = echarts.init(document.getElementById('fishPieChart'));
    const fishHeatmap = echarts.init(document.getElementById('fishHeatmap'));

    const fishDetails = {
        '青鱼': {
            scientific: 'Mylopharyngodon piceus',
            habitat: '青鱼栖息于江河湖泊的中下层，主要以螺、蚌等底栖动物为食，是中国传统四大家鱼之一。喜欢在水流较缓的深水区活动，适应能力强。',
            frequency: '较常见',
            features: '体长可达1.5米，体重可达30公斤以上。体呈青黑色，背部较深，腹部灰白色。鳞片较大，侧线明显。',
            image: 'img/青鱼2.jpg'
        },
        '草鱼': {
            scientific: 'Ctenopharyngodon idella',
            habitat: '草鱼是典型的草食性鱼类，主要以水生植物和岸边杂草为食。喜欢栖息于江河湖泊的中下层和近岸多水草区域。',
            frequency: '常见',
            features: '体长可达1米以上，体重可达20公斤。体呈茶黄色，背部青灰，腹部灰白。鳞片中等大小，侧线完整。',
            image: 'img/草鱼.jpg'
        },
        '鲢鱼': {
            scientific: 'Hypophthalmichthys molitrix',
            habitat: '鲢鱼是滤食性鱼类，主要以浮游生物为食。喜欢栖息于江河湖泊的中上层，行动敏捷，常跳跃。',
            frequency: '常见',
            features: '体长可达1米，体重可达15公斤。体呈银白色，背部青灰。头小，眼大，鳞片细小。',
            image: 'img/鲢鱼.jpg'
        },
        '鳙鱼': {
            scientific: 'Aristichthys nobilis',
            habitat: '鳙鱼也是滤食性鱼类，主要以浮游动物为食。头部较大，俗称"胖头鱼"。喜欢栖息于江河湖泊的中上层。',
            frequency: '较常见',
            features: '体长可达1.2米，体重可达30公斤。头部宽大，约占体长的1/3。体呈暗褐色，背部有黑色斑点。',
            image: 'img/鳙鱼2.jpg'
        },
        '金鱼': {
            scientific: 'Carassius auratus',
            habitat: '金鱼是由鲫鱼人工选育而来的观赏鱼类，适应能力强，喜欢栖息于静水或缓流的水域。',
            frequency: '较少见',
            features: '体型多样，颜色丰富，有红、橙、黄、白、黑等多种色彩。鳞片有正常鳞、透明鳞、珍珠鳞等类型。',
            image: 'img/金鱼2.jpg'
        },
        '其他': {
            scientific: 'Unknown',
            habitat: '未识别的鱼类，可能是本地常见的小型鱼类或外来物种。',
            frequency: '偶见',
            features: '体型较小，通常在10-20厘米之间。颜色多样，适应性强。',
            image: 'img/logo.jpg' // 或者换成您想要的默认图片路径
        }
    };

    fishPieChart.on('click', function (params) {
        const fishName = params.name;
        const fishDetail = fishDetails[fishName];

        if (fishDetail) {
            document.getElementById('detailFishName').innerHTML = `<i class="fas fa-fish"></i> ${fishName} 详情`;
            document.getElementById('detailFishScientific').textContent = `学名: ${fishDetail.scientific}`;
            document.getElementById('detailFishHabitat').textContent = fishDetail.habitat;
            document.getElementById('detailFishFrequency').textContent = `常见度: ${fishDetail.frequency}`;
            document.getElementById('detailFishFeatures').textContent = fishDetail.features;

            const imageContainer = document.getElementById('detailFishImage');
            imageContainer.innerHTML = `<img src="${fishDetail.image}" style="width: 100%; height: 100%; object-fit: cover; border-radius: 1rem;">`;

            document.getElementById('fishDetailCard').style.display = 'block';
            document.getElementById('overlay').style.display = 'block';
        }
    });

    function addFishRecognition(fishName, confidence = null) {
        const timeStr = formatTime();
        const conf = confidence || Math.floor(Math.random() * 5) + 95 + '%';
        document.getElementById('latestFishName').textContent = fishName;
        document.getElementById('latestFishConf').textContent = '置信度: ' + conf;
        document.getElementById('latestFishTime').textContent = '识别时间: ' + timeStr;

        const existingFish = fishHistory.find(f => f.name === fishName);
        if (existingFish) { existingFish.count++; existingFish.time = timeStr; }
        else { fishHistory.unshift({ time: timeStr, name: fishName, confidence: conf, count: 1 }); }
        if (fishHistory.length > 10) fishHistory.pop();
        renderFishHistory();
    }

    function renderFishHistory() {
        let html = '';
        fishHistory.forEach(item => { html += `<tr><td>${item.time}</td><td>${item.name}</td><td>${item.confidence}</td><td>${item.count}</td></tr>`; });
        document.getElementById('fishHistoryBody').innerHTML = html || '<tr><td colspan="4" style="text-align:center;">暂无记录</td></tr>';
        updateFishPieChart(); updateFishHeatmap();
    }

    function updateFishPieChart() {
        fishPieChart.clear();
        if (!fishHistory.length) return;

        const fishColors = {
            '鳙鱼': '#6888ff',
            '鲢鱼': '#8df05d',
            '青鱼': '#ffb067',
            '金鱼': '#ff5e5e',
            '其他': '#65dfff',
            '草鱼': '#00ad50'
        };

        const pieData = fishHistory.map(item => ({
            name: item.name,
            value: item.count,
            itemStyle: { color: fishColors[item.name] || '#a0d0e6' }
        }));

        fishPieChart.setOption({
            tooltip: {
                trigger: 'item',
                backgroundColor: '#ffffff',
                borderColor: 'transparent',
                padding: 12,
                extraCssText: 'box-shadow: 0 4px 12px rgba(0,0,0,0.15); border-radius: 6px;',
                textStyle: { color: '#333' },
                formatter: function (params) {
                    return `
                        <div style="font-size:12px;color:#999;margin-bottom:6px;">鱼类</div>
                        <div style="display:flex;align-items:center;justify-content:space-between;font-weight:bold;font-size:14px;color:#333;">
                            <span>${params.marker} <span style="margin-left:4px;">${params.name}</span></span>
                            <span style="margin-left:25px;font-size:16px;">${params.value}</span>
                        </div>
                    `;
                }
            },
            legend: {
                orient: 'vertical',
                left: '20%',
                top: 'middle',
                itemWidth: 26,
                itemHeight: 14,
                icon: 'roundRect',
                textStyle: { color: '#ffffff', fontSize: 13 },
                data: ['鳙鱼', '鲢鱼', '青鱼', '金鱼', '其他', '草鱼']
            },
            series: [{
                type: 'pie',
                radius: '75%',
                center: ['65%', '50%'],
                data: pieData,
                label: {
                    color: '#ffffff',
                    fontSize: 14,
                    formatter: '{b}'
                },
                labelLine: {
                    lineStyle: { color: '#a0d0e6' },
                    smooth: 0.2,
                    length: 10,
                    length2: 20
                }
            }]
        });
    }

    function updateFishHeatmap() {
        const heatmapData = [];
        const fishTypeMap = new Map();
        let maxDensity = 10;

        if (!fishHistory.length) {
            const fishTypes = ['草鱼', '鲢鱼', '青鱼', '鳙鱼', '金鱼', '其他'];
            for (let i = 0; i < 20; i++) {
                const x = Math.floor(Math.random() * 20);
                const y = Math.floor(Math.random() * 10);
                const value = Math.floor(Math.random() * 10) + 1;
                const fishType = fishTypes[Math.floor(Math.random() * fishTypes.length)];
                heatmapData.push([x, y, value]);
                fishTypeMap.set(`${x},${y}`, fishType);
            }
        } else {
            fishHistory.forEach((fish) => {
                for (let i = 0; i < fish.count; i++) {
                    const x = Math.floor(Math.random() * 20);
                    const y = Math.floor(Math.random() * 10);
                    const density = fish.count * (Math.floor(Math.random() * 5) + 1);
                    heatmapData.push([x, y, density]);
                    fishTypeMap.set(`${x},${y}`, fish.name);
                }
            });

            heatmapData.forEach(item => {
                if (item[2] > maxDensity) maxDensity = item[2];
            });
        }

        fishHeatmap.setOption({
            tooltip: {
                position: 'top',
                backgroundColor: '#ffffff',
                borderColor: '#e0e0e0',
                borderWidth: 1,
                padding: [10, 15],
                textStyle: { color: '#333' },
                formatter: function (params) {
                    const key = `${params.value[0]},${params.value[1]}`;
                    const fishType = fishTypeMap.get(key) || '鱼';
                    return `<span style="font-size:14px;color:#666;">${fishType}密度：</span><span style="font-size:16px;color:#333;">${params.value[2]}</span>`;
                }
            },
            grid: {
                height: '70%',
                top: '10%',
                left: '5%',
                right: '15%'
            },
            xAxis: {
                type: 'category',
                data: Array.from({ length: 20 }, (_, i) => i + 1),
                splitArea: { show: true },
                axisLabel: { color: '#e0f0ff' }
            },
            yAxis: {
                type: 'category',
                data: Array.from({ length: 10 }, (_, i) => i + 1),
                splitArea: { show: true },
                axisLabel: { color: '#e0f0ff' }
            },
            visualMap: {
                min: 0,
                max: maxDensity,
                calculable: true,
                orient: 'vertical',
                right: '2%',
                top: 'middle',
                textStyle: { color: '#e0f0ff' },
                itemWidth: 15,
                itemHeight: 150,
                inRange: {
                    color: ['#fdf1b7', '#db5757', '#bd3a3a']
                }
            },
            series: [{
                name: '鱼群密度',
                type: 'heatmap',
                data: heatmapData,
                label: { show: false },
                itemStyle: {
                    borderWidth: 0
                },
                emphasis: {
                    itemStyle: {
                        shadowBlur: 10,
                        shadowColor: 'rgba(0, 0, 0, 0.5)',
                        borderColor: '#fff',
                        borderWidth: 1
                    }
                }
            }]
        });
    }

    function autoSimulateFish() {
        if (!hasReceivedRealData || !isWsConnected) addFishRecognition(fishTypes[Math.floor(Math.random() * fishTypes.length)]);
    }

    function startFishRecognition() {
        if (fishTimer) clearInterval(fishTimer);
        fishTimer = setInterval(autoSimulateFish, 4000);
        document.getElementById('startFishRecognitionBtn').innerHTML = '<i class="fas fa-stop"></i> 停止识别';
    }

    function stopFishRecognition() {
        if (fishTimer) clearInterval(fishTimer);
        document.getElementById('startFishRecognitionBtn').innerHTML = '<i class="fas fa-play"></i> 开始识别';
    }

    document.getElementById('startFishRecognitionBtn').addEventListener('click', function () { this.innerHTML.includes('停止') ? stopFishRecognition() : startFishRecognition(); });

    const fishImageUpload = document.getElementById('fishImageUpload');
    const uploadedImageContainer = document.getElementById('uploadedImage');
    const uploadLoading = document.getElementById('uploadLoading');
    const uploadFishName = document.getElementById('uploadFishName');
    const uploadFishConf = document.getElementById('uploadFishConf');
    const uploadRecognitionBtn = document.getElementById('uploadRecognitionBtn');

    let uploadedImageBase64 = null;

    if (fishImageUpload) {
        fishImageUpload.addEventListener('change', function (e) {
            const file = e.target.files[0];
            if (file) {
                const reader = new FileReader();
                reader.onload = function (event) {
                    uploadedImageContainer.style.backgroundImage = `url(${event.target.result})`;
                    uploadedImageContainer.style.backgroundSize = 'contain';
                    uploadedImageContainer.style.backgroundPosition = 'center';
                    uploadedImageContainer.style.backgroundRepeat = 'no-repeat';
                    uploadedImageContainer.innerHTML = '';
                    uploadedImageBase64 = event.target.result;
                    uploadLoading.style.display = 'block';
                    uploadLoading.innerHTML = '<i class="fas fa-clock"></i> 等待点击识别';
                    uploadLoading.style.color = '#a0d0e6';
                    uploadFishName.style.display = 'none';
                    uploadFishConf.style.display = 'none';
                };
                reader.readAsDataURL(file);
            }
        });
    }

    if (uploadRecognitionBtn) {
        uploadRecognitionBtn.addEventListener('click', async function () {
            if (!uploadedImageBase64) { showToast('请先上传或选择一张图片！', '#ffaa5e'); return; }
            uploadLoading.style.display = 'block';
            uploadLoading.style.color = '#3fc3ff';
            uploadLoading.innerHTML = '<i class="fas fa-spinner fa-spin"></i> AI 深度分析中...';
            uploadFishName.style.display = 'none';
            uploadFishConf.style.display = 'none';

            try {
                const response = await fetch('/api/recognize', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image: uploadedImageBase64 }) });
                const result = await response.json();
                uploadLoading.style.display = 'none';
                if (result.success) {
                    uploadFishName.textContent = result.name;
                    uploadFishConf.textContent = '置信度: ' + result.confidence;
                    uploadFishName.style.display = 'block'; uploadFishConf.style.display = 'block';
                    addFishRecognition(result.name, result.confidence);
                    showToast('图片识别成功！', '#8de05a');
                } else {
                    showToast('识别失败: ' + result.error, '#ff5e5e');
                    uploadLoading.style.display = 'block';
                    uploadLoading.innerHTML = '<i class="fas fa-exclamation-triangle" style="color:var(--accent-red)"></i> 识别失败';
                }
            } catch (error) {
                console.error('API 请求失败:', error);
                uploadLoading.style.display = 'block';
                uploadLoading.style.color = 'var(--accent-red)';
                uploadLoading.innerHTML = '<i class="fas fa-network-wired"></i> 网络异常';
                showToast('无法连接到服务器进行分析', '#ff5e5e');
            }
        });
    }

    const clearFishHistoryBtn = document.getElementById('clearFishHistoryBtn');
    if (clearFishHistoryBtn) {
        clearFishHistoryBtn.addEventListener('click', function () {
            fishHistory = []; renderFishHistory();
            document.getElementById('latestFishName').textContent = '--';
            document.getElementById('latestFishConf').textContent = '--';
            document.getElementById('latestFishTime').textContent = '--';
            showToast('识别历史已成功清空', '#8de05a');
        });
    }

    function updateWaterAnalysis() {
        const ld = depthData.length ? depthData[depthData.length - 1] : 25;
        waterAnalysisText.textContent = `当前水域环境评测：设备处于 ${ld.toFixed(1)}cm 深度，通讯${isWsConnected ? '正常' : '已断开(本地保护中)'}，水质数据一切平稳。`;
    }

    window.addEventListener('resize', function () {
        if (chartDepth) { chartDepth.resize(); chartTurbidity.resize(); chartTDS.resize(); chartPh.resize(); }
        if (fishPieChart) { fishPieChart.resize(); fishHeatmap.resize(); }
    });

    mainApp.style.display = 'none';
    loginPage.style.display = 'block';
})();