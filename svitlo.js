/**
 * Lampa: хватит ли света до конца фильма или серии.
 * Графики: github.com/AlexSoft132/outage-data, запасной источник github.com/uapowerguardkit/outage-data-ua.
 * Настройки: Настройки > График света.
 */
(function () {
    'use strict';

    var HOUR = 3600;
    var CACHE_TIME = 10 * 60 * 1000;
    var SOURCES = [
        'https://raw.githubusercontent.com/AlexSoft132/outage-data/main/data/',
        'https://raw.githubusercontent.com/uapowerguardkit/outage-data-ua/main/data/' // без ЦЭК и Винницы
    ];

    // [по-русски, українською]
    var REGIONS = {
        'none': ['Не выбран', 'Не вибрано'],
        'dnipro': ['Днепр и область: ДТЭК', 'Дніпро та область: ДТЕК'],
        'dnipro-cek': ['Днепр и область: ЦЭК', 'Дніпро та область: ЦЕК'],
        'kyiv': ['Киев: ДТЭК', 'Київ: ДТЕК'],
        'kyiv-region': ['Киевская область: ДТЭК', 'Київська область: ДТЕК'],
        'odesa': ['Одесса и область: ДТЭК', 'Одеса та область: ДТЕК'],
        'vinnytsia': ['Винницкая область', 'Вінницька область'],
        'volyn': ['Волынская область', 'Волинська область'],
        'zhytomyr': ['Житомирская область', 'Житомирська область'],
        'zakarpattia': ['Закарпатская область', 'Закарпатська область'],
        'zaporizhzhia': ['Запорожская область', 'Запорізька область'],
        'ivano-frankivsk': ['Ивано-Франковская область', 'Івано-Франківська область'],
        'kirovohrad': ['Кировоградская область', 'Кіровоградська область'],
        'lviv': ['Львовская область', 'Львівська область'],
        'mykolaiv': ['Николаевская область', 'Миколаївська область'],
        'poltava': ['Полтавская область', 'Полтавська область'],
        'rivne': ['Ровенская область', 'Рівненська область'],
        'sumy': ['Сумская область', 'Сумська область'],
        'ternopil': ['Тернопольская область', 'Тернопільська область'],
        'kharkiv': ['Харьковская область', 'Харківська область'],
        'khmelnytskyi': ['Хмельницкая область', 'Хмельницька область'],
        'cherkasy': ['Черкасская область', 'Черкаська область'],
        'chernivtsi': ['Черновицкая область', 'Чернівецька область'],
        'chernihiv': ['Черниговская область', 'Чернігівська область']
    };

    var TEXT = {
        title: ['График света', 'Графік світла'],
        region: ['Регион и оператор', 'Регіон і оператор'],
        group: ['Группа', 'Група'],
        mode: ['Когда показывать', 'Коли показувати'],
        mode_lack: ['Если света не хватит', 'Якщо світла не вистачить'],
        mode_always: ['При каждом запуске', 'При кожному запуску'],
        mode_none: ['Никогда', 'Ніколи'],
        choose_region: ['Сначала выберите регион', 'Спочатку виберіть регіон'],
        choose_group: ['Не выбрана', 'Не вибрано'],
        loading: ['Загрузка...', 'Завантаження...'],
        error: ['Не удалось загрузить график', 'Не вдалося завантажити графік'],
        no_today: ['Нет графика на сегодня', 'Немає графіка на сьогодні'],
        no_outages: ['Сегодня без отключений', 'Сьогодні без відключень'],
        today: ['Сегодня без света', 'Сьогодні без світла'],
        possible: ['возможно', 'можливо'],
        lack: ['Света не хватит до конца', 'Світла не вистачить до кінця'],
        maybe: ['Света может не хватить', 'Світла може не вистачити'],
        enough: ['Света хватит', 'Світла вистачить'],
        off_now: ['По графику света сейчас нет', 'За графіком світла зараз немає'],
        off_at: ['Отключение в', 'Відключення о'],
        left: ['останется досмотреть', 'залишиться додивитися'],
        on_at: ['Включат в', 'Увімкнуть о'],
        next_at: ['Ближайшее отключение в', 'Найближче відключення о'],
        no_next: ['Отключений в графике больше нет', 'Відключень у графіку більше немає'],
        unknown: ['График дальше ещё не опубликован', 'Графік далі ще не опубліковано'],
        emergency: ['Экстренные отключения: график может не действовать', 'Екстрені відключення: графік може не діяти'],
        min: ['мин', 'хв'],
        hour: ['ч', 'год']
    };

    /* ---------- Разбор графика ---------- */

    // Половины часа: 1 - нет света, 2 - возможно нет, 0 - есть
    var HALVES = {yes: [0, 0], no: [1, 1], first: [1, 0], second: [0, 1], maybe: [2, 2], mfirst: [2, 0], msecond: [0, 2]};

    // Часть областей помечает сутки полуночью UTC, а не Киева
    function dayStart(key) {
        if (key % (24 * HOUR)) return key;

        var utc = new Date(key * 1000);

        return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate()).getTime() / 1000;
    }

    // -> {from, to, list: [{start, end, type}]} в секундах, соседние отрезки склеены
    function parse(json, group) {
        var days = (json && json.fact && json.fact.data) || {};
        var result = {from: 0, to: 0, list: []};

        Object.keys(days).map(Number).sort(function (a, b) { return a - b; }).forEach(function (key) {
            var hours = days[key][group];

            if (!hours) return;

            var start = dayStart(key);

            for (var h = 1; h <= 24; h++) {
                var halves = HALVES[hours[h]];

                if (!halves) continue;

                for (var i = 0; i < 2; i++) {
                    var from = start + (h - 1) * HOUR + i * HOUR / 2;
                    var last = result.list[result.list.length - 1];

                    if (!result.from) result.from = from;
                    result.to = from + HOUR / 2;

                    if (!halves[i]) continue;
                    if (last && last.end == from && last.type == halves[i]) last.end = result.to;
                    else result.list.push({start: from, end: result.to, type: halves[i]});
                }
            }
        });

        return result;
    }

    // Что показать для видео, которое идёт с now до finish
    function check(schedule, now, finish) {
        if (now < schedule.from || now >= schedule.to) return null;

        function find(test) {
            return schedule.list.filter(test)[0];
        }

        var current = find(function (a) { return a.type == 1 && a.start <= now && a.end > now; });
        var lack = find(function (a) { return a.type == 1 && a.start > now && a.start < finish; });
        var maybe = find(function (a) { return a.type == 2 && a.end > now && a.start < finish; });

        if (lack) return {type: 'lack', outage: lack};
        if (current) return {type: 'off_now', outage: current};
        if (maybe) return {type: 'maybe', outage: maybe};
        if (finish > schedule.to) return {type: 'unknown'};

        return {type: 'enough', outage: find(function (a) { return a.start > now; })};
    }

    if (typeof Lampa == 'undefined') {
        module.exports = {parse: parse, check: check};

        return;
    }

    if (window.plugin_svitlo) return;
    window.plugin_svitlo = true;

    /* ---------- Загрузка ---------- */

    var cache = {};

    function load(region, success, error) {
        var saved = cache[region];

        if (saved && Date.now() - saved.time < CACHE_TIME) return success(saved.json);

        function from(index) {
            if (index >= SOURCES.length) return error();

            var network = new Lampa.Reguest();

            network.timeout(10000);
            network.silent(SOURCES[index] + region + '.json', function (json) {
                if (!json || !json.fact || !json.fact.data) return from(index + 1);

                cache[region] = {time: Date.now(), json: json};

                success(json);
            }, function () {
                from(index + 1);
            });
        }

        from(0);
    }

    function isEmergency(json) {
        return /екстрен/i.test(JSON.stringify([json.attention, json.emergency]));
    }

    /* ---------- Тексты ---------- */

    function lang(pair) {
        return pair[Lampa.Storage.get('language', 'ru') == 'uk' ? 1 : 0];
    }

    function clock(time) {
        var date = new Date(time * 1000);

        return ('0' + date.getHours()).slice(-2) + ':' + ('0' + date.getMinutes()).slice(-2);
    }

    function duration(seconds) {
        var minutes = Math.max(1, Math.round(seconds / 60));
        var hours = Math.floor(minutes / 60);

        return (hours ? hours + ' ' + lang(TEXT.hour) + ' ' : '') + (minutes % 60 || !hours ? minutes % 60 + ' ' + lang(TEXT.min) : '').trim();
    }

    function groupName(region, group) {
        var name = group.replace('GPV', '');

        return region == 'chernivtsi' ? name.replace(/\.1$/, '') : name; // там 12 групп без подгрупп
    }

    function todayText(json, group) {
        var schedule = parse(json, group);
        var midnight = new Date();

        midnight.setHours(0, 0, 0, 0);

        var from = midnight.getTime() / 1000;
        var to = from + 24 * HOUR;

        if (schedule.from > from || schedule.to < to) return lang(TEXT.no_today);

        var list = schedule.list.filter(function (a) {
            return a.end > from && a.start < to;
        }).map(function (a) {
            return clock(Math.max(a.start, from)) + '–' + (a.end >= to ? '24:00' : clock(a.end)) + (a.type == 2 ? ' (' + lang(TEXT.possible) + ')' : '');
        });

        return (list.length ? lang(TEXT.today) + ': ' + list.join(', ') : lang(TEXT.no_outages)) + (isEmergency(json) ? '. ' + lang(TEXT.emergency) : '');
    }

    /* ---------- Окошко ---------- */

    var ICON = '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M13.5 2L4.5 13.5H11L10 22l9.5-12H13l.5-8z" fill="currentColor"/></svg>';
    var popup, popup_timer;

    function hidePopup() {
        clearTimeout(popup_timer);

        if (popup) popup.remove();

        popup = null;
    }

    function showPopup(type, title, text) {
        hidePopup();

        popup = $('<div class="svitlo svitlo--' + type + '"><div class="svitlo__icon">' + ICON + '</div><div>' +
            '<div class="svitlo__title">' + title + '</div><div class="svitlo__text">' + text.join('<br>') + '</div></div></div>');

        Lampa.Player.render().append(popup);

        popup_timer = setTimeout(hidePopup, 10000);
    }

    function notify(result, schedule, finish, emergency) {
        var type = result.type;
        var outage = result.outage;
        var text = [];

        if (Lampa.Storage.field('svitlo_mode') != 'always' && type != 'lack' && type != 'maybe') return;

        // Конец отрезка на краю графика ещё не значит, что свет включат
        var on = outage && outage.end < schedule.to ? lang(TEXT.on_at) + ' ' + clock(outage.end) : '';

        if (type == 'lack' || type == 'maybe') {
            text.push(lang(TEXT.off_at) + ' ' + clock(outage.start) + ', ' + lang(TEXT.left) + ' ' + duration(finish - Math.max(outage.start, Date.now() / 1000)));
            if (on) text.push(on);
        }
        else if (type == 'off_now') { if (on) text.push(on); }
        else if (type == 'enough') text.push(outage ? lang(TEXT.next_at) + ' ' + clock(outage.start) : lang(TEXT.no_next));

        if (emergency) text.push(lang(TEXT.emergency));

        showPopup(type, lang(TEXT[type]), text);
    }

    /* ---------- Плеер ---------- */

    var watching = null; // {play, ticks}

    function onLoaded() {
        var play = Lampa.Player.playdata();

        if (play && !play.iptv && !(watching && watching.play === play)) watching = {play: play, ticks: 0};
    }

    function onTime(e) {
        if (!watching || watching.ticks < 0) return;

        // Ждём ответа на "Продолжить с ...?", иначе остаток посчитается от начала
        if (watching.play.timeline && watching.play.timeline.waiting_for_user) return;

        // Пара секунд, чтобы плеер успел перемотать на сохранённое место
        if (++watching.ticks < 10) return;

        watching.ticks = -1;

        var region = Lampa.Storage.field('svitlo_region');
        var group = Lampa.Storage.get('svitlo_group', '');

        if (region == 'none' || !group || Lampa.Storage.field('svitlo_mode') == 'none') return;
        if (!isFinite(e.duration) || !e.duration) return;

        var state = watching;

        load(region, function (json) {
            if (watching !== state) return;

            var video = Lampa.PlayerVideo.video();
            var now = Date.now() / 1000;
            var finish = now + (video.duration - video.currentTime) / (video.playbackRate || 1);
            var schedule = parse(json, group);
            var result = check(schedule, now, finish);

            console.log('Svitlo', region, group, result ? result.type : 'нет графика');

            if (result) notify(result, schedule, finish, isEmergency(json));
        }, function () {
            console.log('Svitlo', 'не удалось загрузить график', region);
        });
    }

    /* ---------- Настройки ---------- */

    var group_item;

    function updateGroup() {
        if (!group_item) return;

        var item = group_item;
        var region = Lampa.Storage.field('svitlo_region');
        var group = Lampa.Storage.get('svitlo_group', '');
        var descr = item.find('.settings-param__descr');

        item.find('.settings-param__value').text(group ? groupName(region, group) : lang(TEXT.choose_group));

        if (region == 'none') return descr.text(lang(TEXT.choose_region));
        if (!group) return descr.text('');

        descr.text(lang(TEXT.loading));

        load(region, function (json) {
            if (Lampa.Storage.field('svitlo_region') == region) descr.text(todayText(json, group));
        }, function () {
            descr.text(lang(TEXT.error));
        });
    }

    function selectGroup() {
        var region = Lampa.Storage.field('svitlo_region');

        if (region == 'none') return Lampa.Noty.show(lang(TEXT.choose_region));

        load(region, function (json) {
            var days = json.fact.data;
            var groups = {};

            Object.keys(days).forEach(function (key) {
                Object.keys(days[key]).forEach(function (name) {
                    if (/^GPV\d+(\.\d+)?$/.test(name)) groups[name] = true;
                });
            });

            // 10.1 должна идти после 9.1
            var list = Object.keys(groups).sort(function (a, b) {
                var x = a.replace('GPV', '').split('.');
                var y = b.replace('GPV', '').split('.');

                return x[0] - y[0] || (x[1] || 0) - (y[1] || 0);
            });

            if (!list.length) return Lampa.Noty.show(lang(TEXT.no_today));

            function back() {
                Lampa.Controller.toggle('settings_component');
            }

            Lampa.Select.show({
                title: lang(TEXT.group),
                items: list.map(function (name) {
                    return {title: groupName(region, name), group: name, selected: name == Lampa.Storage.get('svitlo_group', '')};
                }),
                onSelect: function (item) {
                    Lampa.Storage.set('svitlo_group', item.group);
                    back();
                    updateGroup();
                },
                onBack: back
            });
        }, function () {
            Lampa.Noty.show(lang(TEXT.error));
        });
    }

    function addSettings() {
        var regions = {};

        Object.keys(REGIONS).forEach(function (id) {
            regions[id] = lang(REGIONS[id]);
        });

        Lampa.SettingsApi.addComponent({component: 'svitlo', name: lang(TEXT.title), icon: ICON});

        Lampa.SettingsApi.addParam({
            component: 'svitlo',
            param: {name: 'svitlo_region', type: 'select', values: regions, default: 'none'},
            field: {name: lang(TEXT.region)},
            onChange: function () {
                Lampa.Storage.set('svitlo_group', '');
                updateGroup();
            }
        });

        Lampa.SettingsApi.addParam({
            component: 'svitlo',
            param: {type: 'static'},
            field: {name: lang(TEXT.group), description: ' '},
            onRender: function (item) {
                group_item = item;

                item.find('.settings-param__name').after('<div class="settings-param__value"></div>');
                item.on('hover:enter', selectGroup);

                updateGroup();
            }
        });

        Lampa.SettingsApi.addParam({
            component: 'svitlo',
            param: {
                name: 'svitlo_mode',
                type: 'select',
                values: {lack: lang(TEXT.mode_lack), always: lang(TEXT.mode_always), none: lang(TEXT.mode_none)},
                default: 'lack'
            },
            field: {name: lang(TEXT.mode)}
        });
    }

    function start() {
        $('head').append('<style>' +
            '@keyframes svitlo-show{from{opacity:0;transform:translate(-50%,-2em)}to{opacity:1;transform:translate(-50%,0)}}' +
            '.svitlo{position:absolute;top:2em;left:50%;transform:translate(-50%,0);z-index:20;display:flex;align-items:center;padding:1.2em 1.6em;color:#fff;background:rgba(30,31,33,.94);border-radius:1em;pointer-events:none;white-space:nowrap;animation:svitlo-show .3s ease-out}' +
            '.svitlo__icon{flex-shrink:0;width:2.8em;height:2.8em;margin-right:1.2em;color:#7ddc8b}' +
            '.svitlo--lack .svitlo__icon,.svitlo--off_now .svitlo__icon{color:#ff6b5e}' +
            '.svitlo--maybe .svitlo__icon,.svitlo--unknown .svitlo__icon{color:#ffc14d}' +
            '.svitlo__icon svg{width:100%;height:100%}' +
            '.svitlo__title{font-size:1.5em;font-weight:600}' +
            '.svitlo__text{margin-top:.3em;font-size:1.15em;line-height:1.4;opacity:.8}' +
            '</style>');

        addSettings();

        Lampa.PlayerVideo.listener.follow('loadeddata', onLoaded);
        Lampa.PlayerVideo.listener.follow('timeupdate', onTime);
        Lampa.Player.listener.follow('destroy', function () {
            watching = null;
            hidePopup();
        });
    }

    if (window.appready) start();
    else Lampa.Listener.follow('app', function (e) {
        if (e.type == 'ready') start();
    });
})();
