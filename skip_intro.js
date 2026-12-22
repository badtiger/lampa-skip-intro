/**
 * Lampa: автопропуск заставок в сериалах.
 * Таймкоды: skipdb.tv, запасной источник theintrodb.org.
 * Работает во встроенном плеере. Настройки: Настройки > Пропуск заставок.
 */
(function () {
    'use strict';

    if (window.plugin_skip_intro) return;
    window.plugin_skip_intro = true;

    var MAX_INTRO = 120; // длиннее не бывает: это ошибка разметки, пропуск съел бы часть серии
    var MAX_DRIFT = 60;  // насколько длина файла может отличаться от размеченного релиза, сек

    var ICON = '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M4 5.5v13l8-6.5-8-6.5zM12 5.5v13l8-6.5-8-6.5z" fill="currentColor"/><path d="M21 5v14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

    var current = null; // {play, ep, intro, done}
    var popup = null;
    var popup_timer;

    function log(text) {
        console.log('SkipIntro', text);
    }

    function request(url, success, error) {
        var network = new Lampa.Reguest();

        network.timeout(10000);
        network.silent(url, success, error);
    }

    // Номер серии: из данных плеера, иначе из названия ("S01E05", "S1 / Серия 5")
    function episodeOf(play) {
        if (play.season && play.episode) return {season: parseInt(play.season), episode: parseInt(play.episode)};

        var match = /\bS(\d{1,2})\D{1,12}(\d{1,3})\b/i.exec((play.title || '') + ' ' + (play.path || ''));

        return match ? {season: parseInt(match[1]), episode: parseInt(match[2])} : null;
    }

    function makeIntro(segment) {
        if (!segment || !segment.end_ms) return null;

        var start = (segment.start_ms || 0) / 1000;
        var end = segment.end_ms / 1000;

        return end > start && end - start <= MAX_INTRO ? {start: start, end: end} : null;
    }

    function fromSkipDb(imdb, ep, duration, done) {
        var url = 'https://api.skipdb.tv/api/segments?type=intro&imdb_id=' + imdb + '&season=' + ep.season + '&episode=' + ep.episode;

        if (duration) url += '&duration=' + Math.round(duration);

        request(url, function (json) {
            var segment = json && json.segments && json.segments.intro;

            if (segment && segment.match == 'out-of-range' && Math.abs(segment.offset_ms) > MAX_DRIFT * 1000) {
                log('другой монтаж, разница ' + Math.round(segment.offset_ms / 1000) + ' сек, не пропускаю');

                return done(null, true);
            }

            done(makeIntro(segment));
        }, function () {
            done(null);
        });
    }

    function fromIntroDb(tmdb, ep, done) {
        request('https://api.theintrodb.org/v4/media?tmdb_id=' + tmdb + '&season=' + ep.season + '&episode=' + ep.episode, function (json) {
            done(makeIntro(json && json.intro && json.intro[0]));
        }, function () {
            done(null);
        });
    }

    function findIntro(card, ep, duration, done) {
        var is_tmdb = !card.source || card.source == 'tmdb' || card.source == 'cub';

        function fallback() {
            if (is_tmdb) fromIntroDb(card.id, ep, done);
            else done(null);
        }

        function byImdb(imdb) {
            if (!imdb) return fallback();

            fromSkipDb(imdb, ep, duration, function (intro, stop) {
                if (intro || stop) done(intro);
                else fallback();
            });
        }

        if (card.imdb_id || !is_tmdb) byImdb(card.imdb_id);
        else Lampa.Api.sources.tmdb.external_imdb_id({type: 'tv', id: card.id}, byImdb);
    }

    function onLoaded(e) {
        var play = Lampa.Player.playdata();

        // Смена качества снова шлёт loadeddata для той же серии
        if (!play || play.iptv || (current && current.play === play)) return;

        // Источник сам прислал сегменты, их пропустит Lampa
        if (play.segments && play.segments.skip && play.segments.skip.length) return;

        var card = play.card || (Lampa.Activity.active() || {}).movie;
        var ep = episodeOf(play);

        if (!card || !(card.original_name || card.number_of_seasons) || !ep) return log('не сериал или неизвестен номер серии');

        var state = current = {play: play, ep: ep, intro: null, done: false};

        findIntro(card, ep, isFinite(e.duration) ? e.duration : 0, function (intro) {
            state.intro = intro;

            log('S' + ep.season + 'E' + ep.episode + ': ' + (intro ? intro.start + '-' + intro.end + ' сек' : 'заставка не найдена'));
        });
    }

    function onTime(e) {
        if (!current || !current.intro || current.done) return;
        if (e.current < current.intro.start || e.current >= current.intro.end - 1) return;
        if (!Lampa.Storage.field('skip_intro_enabled')) return;

        // Один раз за серию: если перемотать назад, заставка проиграется
        current.done = true;

        Lampa.PlayerVideo.video().currentTime = current.intro.end;

        notify(current.ep, Math.round(current.intro.end - e.current));
    }

    function notify(ep, seconds) {
        var type = Lampa.Storage.field('skip_intro_notice');

        if (type == 'line') Lampa.Noty.show('Заставка пропущена');
        if (type != 'window') return;

        hidePopup();

        popup = $('<div class="skip-intro"><div class="skip-intro__icon">' + ICON + '</div><div>' +
            '<div class="skip-intro__title">Заставка пропущена</div>' +
            '<div class="skip-intro__text">Сезон ' + ep.season + ', серия ' + ep.episode + ' · ' + seconds + ' сек</div>' +
            '</div><div class="skip-intro__line"></div></div>');

        Lampa.Player.render().append(popup);

        popup_timer = setTimeout(hidePopup, 5000);
    }

    function hidePopup() {
        clearTimeout(popup_timer);

        if (popup) popup.remove();

        popup = null;
    }

    function addStyle() {
        $('head').append('<style>' +
            '@keyframes skip-intro-show{from{opacity:0;transform:translateX(2em)}to{opacity:1;transform:none}}' +
            '@keyframes skip-intro-line{from{transform:scaleX(1)}to{transform:scaleX(0)}}' +
            '.skip-intro{position:absolute;top:2em;right:2em;z-index:20;display:flex;align-items:center;padding:1.2em 1.6em;overflow:hidden;color:#fff;background:rgba(30,31,33,.94);border-radius:1em;pointer-events:none;animation:skip-intro-show .3s ease-out}' +
            '.skip-intro__icon{flex-shrink:0;width:2.6em;height:2.6em;margin-right:1.2em}' +
            '.skip-intro__icon svg{width:100%;height:100%}' +
            '.skip-intro__title{font-size:1.5em;font-weight:600}' +
            '.skip-intro__text{margin-top:.3em;font-size:1.15em;opacity:.7}' +
            '.skip-intro__line{position:absolute;left:0;right:0;bottom:0;height:.25em;background:#fff;transform-origin:left;animation:skip-intro-line 5s linear forwards}' +
            '</style>');
    }

    function addSettings() {
        Lampa.SettingsApi.addComponent({component: 'skip_intro', name: 'Пропуск заставок', icon: ICON});

        Lampa.SettingsApi.addParam({
            component: 'skip_intro',
            param: {name: 'skip_intro_enabled', type: 'trigger', default: true},
            field: {name: 'Пропускать заставки', description: 'Автоматически, во встроенном плеере'}
        });

        Lampa.SettingsApi.addParam({
            component: 'skip_intro',
            param: {
                name: 'skip_intro_notice',
                type: 'select',
                values: {window: 'Окошко', line: 'Плашка внизу', none: 'Не показывать'},
                default: 'window'
            },
            field: {name: 'Уведомление о пропуске'}
        });
    }

    function start() {
        addStyle();
        addSettings();

        Lampa.PlayerVideo.listener.follow('loadeddata', onLoaded);
        Lampa.PlayerVideo.listener.follow('timeupdate', onTime);
        Lampa.Player.listener.follow('destroy', function () {
            current = null;
            hidePopup();
        });
    }

    if (window.appready) start();
    else Lampa.Listener.follow('app', function (e) {
        if (e.type == 'ready') start();
    });
})();
