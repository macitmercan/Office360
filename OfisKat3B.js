/*
 * Ofis360 kat plani 3B gorunum direktifi (Three.js r147, yerel: ~/Scripts/three/three.min.js, OrbitControls.js, PointerLockControls.js).
 * Masa rezervasyon ekraninda "3B" sekmesi: kat plani verisini (OfisKatPlaniEntity) oldugu gibi kullanir, sunucuya ek istek atmaz.
 * Kullanim: angular.module("app", ["ofis.kat3b"]) ve
 *   <ofis-kat-3b plan="Plan" secili-masa-id="SeciliMasaId" masa-sec="MasaSec(masaId)"></ofis-kat-3b>
 *
 * Gorunumler:
 *  - Perspektif / Ustten: fareyle dondur, kaydir, yakinlastir (OrbitControls).
 *  - Iceride gez: goz hizasindan yuru (W A S D / ok tuslari, fare ile bak, Shift kos, Esc cik). Duvar ve masalardan gecilmez.
 *  - Secili masadan bak: secili masanin sandalyesine oturmus gibi bakis.
 *  - Tam ekran: tum 3B alan (arac cubugu + lejant) tam ekrana gecer; ayni buton veya Esc ile cikilir.
 * Masaya tiklamak (gezintide: ortadaki nisangahla tiklamak) masayi secer; ekranin MasaSec'i cagrilir.
 * Gezintide / tam ekranda secili masa icin 3B icinde masa karti acilir: rezerve et / iptal et (ekranin fonksiyonlari):
 *   rezerve-et="RezervasyonOlustur(true)" iptal-et="RezervasyonIptal(true)" salt-okunur="SaltOkunurNedeni()" adina="AdinaMetni()"
 *   (fonksiyonlar promise doner: { Successful, Mesaj, IhlalListesi }).
 * Gezintide koridor, giris ve calisma alanlarinda tavandan asili tabelalar yalnizca o alanin adini gosterir;
 * toplanti odalarinin cam duvarlarinda yalnizca oda adi yazan levhalar bulunur.
 *
 * Koordinat: plan (x sag, y asagi, piksel) -> dunya (x, 0, z = y). Olcek: 30 piksel = 1 metre (49x28 px masa ~ 160x90 cm).
 * Kroki ogesi acisi (Aci, saat yonu) -> rotation.y = -Aci.
 * Durum renkleri OfisKatPlaniStilleri'nden (OfisKatPlani.js) alinir; bu dosya ondan sonra yuklenmelidir.
 */
angular.module('ofis.kat3b', [])
    .directive('ofisKat3b', function ($window, $document) {

        var M = 30;                                  // 1 metre = 30 plan pikseli
        var DUVAR_YUKSEKLIK = 2.8 * M;
        var MASA_YUKSEKLIK = 0.74 * M;
        var OTURMA_YUKSEKLIK = 0.47 * M;
        var GOZ_YUKSEKLIK = 1.62 * M;
        var OTURAN_GOZ = 1.2 * M;
        var KAT_YUKSEKLIGI = 36 * 3.3 * M;           // 36. kat: dis zemin bu kadar asagida
        var YURUME_HIZI = 1.6 * M;                   // m/sn
        var KOSMA_HIZI = 3.6 * M;
        var CARPISMA_PAYI = 0.35 * M;

        var stiller = $window.OfisKatPlaniStilleri || { MASA: {}, ALAN: {}, KROKI: {} };

        function masaStili(durum) {
            return stiller.MASA[durum] || stiller.MASA.UYGUN || { dolgu: '#ffffff', cizgi: '#94a3b8' };
        }

        function webglVarMi() {
            try {
                var c = document.createElement('canvas');
                return !!($window.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl')));
            } catch (e) { return false; }
        }

        /* ------------------------------ Prosedurel dokular (resim dosyasi gerekmez) ------------------------------ */

        function tuvalDoku(THREE, boyut, ciz) {
            var t = document.createElement('canvas');
            t.width = t.height = boyut;
            ciz(t.getContext('2d'), boyut);
            var d = new THREE.CanvasTexture(t);
            d.wrapS = d.wrapT = THREE.RepeatWrapping;
            d.encoding = THREE.sRGBEncoding;
            d.anisotropy = 4;
            return d;
        }

        function gurultu(ctx, boyut, adet, renkler, enBuyuk) {
            for (var i = 0; i < adet; i++) {
                ctx.fillStyle = renkler[i % renkler.length];
                var s = Math.random() * (enBuyuk || 2) + 0.5;
                ctx.fillRect(Math.random() * boyut, Math.random() * boyut, s, s);
            }
        }

        function dokulariOlustur(THREE) {
            return {
                hali: tuvalDoku(THREE, 256, function (c, n) {
                    c.fillStyle = '#6f7a8a'; c.fillRect(0, 0, n, n);
                    gurultu(c, n, 9000, ['#7d8899', '#636d7c', '#86909f', '#5b6573'], 1.6);
                }),
                parke: tuvalDoku(THREE, 256, function (c, n) {
                    var renk = ['#b08a63', '#a57f59', '#ba946b', '#9e7752'];
                    for (var y = 0; y < n; y += 32) {
                        for (var x = -(y % 64); x < n; x += 128) {
                            c.fillStyle = renk[(x + y) / 32 & 3]; c.fillRect(x, y, 128, 32);
                            c.strokeStyle = 'rgba(60,40,20,0.35)'; c.strokeRect(x + 0.5, y + 0.5, 128, 32);
                        }
                    }
                    gurultu(c, n, 2500, ['rgba(70,45,25,0.18)', 'rgba(255,240,220,0.12)'], 1.2);
                }),
                karo: tuvalDoku(THREE, 256, function (c, n) {
                    c.fillStyle = '#d6d3ce'; c.fillRect(0, 0, n, n);
                    gurultu(c, n, 3000, ['#cfcbc5', '#dcd9d4', '#c9c5bf'], 1.5);
                    c.strokeStyle = 'rgba(120,115,108,0.45)'; c.lineWidth = 2;
                    for (var i = 0; i <= n; i += 64) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, n); c.stroke(); c.beginPath(); c.moveTo(0, i); c.lineTo(n, i); c.stroke(); }
                }),
                ahsap: tuvalDoku(THREE, 256, function (c, n) {
                    c.fillStyle = '#c9a47a'; c.fillRect(0, 0, n, n);
                    for (var i = 0; i < 70; i++) {
                        c.strokeStyle = 'rgba(' + (110 + Math.random() * 40 | 0) + ',' + (75 + Math.random() * 30 | 0) + ',45,' + (0.12 + Math.random() * 0.2) + ')';
                        c.lineWidth = Math.random() * 2 + 0.5;
                        var y0 = Math.random() * n;
                        c.beginPath(); c.moveTo(0, y0);
                        for (var x = 0; x <= n; x += 16) { c.lineTo(x, y0 + Math.sin(x / 40 + i) * 3); }
                        c.stroke();
                    }
                }),
                siva: tuvalDoku(THREE, 128, function (c, n) {
                    c.fillStyle = '#e8e5df'; c.fillRect(0, 0, n, n);
                    gurultu(c, n, 2500, ['#e1ded7', '#efece7', '#dbd7d0'], 1.2);
                }),
                gokyuzu: (function () {
                    var t = document.createElement('canvas'); t.width = 16; t.height = 512;
                    var c = t.getContext('2d');
                    var g = c.createLinearGradient(0, 0, 0, 512);
                    g.addColorStop(0, '#5b8fd1'); g.addColorStop(0.55, '#a9cdf0'); g.addColorStop(0.75, '#e6eef5'); g.addColorStop(1, '#c9d3dc');
                    c.fillStyle = g; c.fillRect(0, 0, 16, 512);
                    var d = new THREE.CanvasTexture(t); d.encoding = THREE.sRGBEncoding; return d;
                })()
            };
        }

        /** Metin etiketi (her zaman kameraya bakan sprite). */
        function etiketOlustur(THREE, metin, secenek) {
            secenek = secenek || {};
            var boyut = secenek.boyut || 28;
            var dolgu = secenek.dolgu || 'rgba(255,255,255,0.92)';
            var yazi = secenek.yazi || '#0f172a';
            var tuval = document.createElement('canvas');
            var ctx = tuval.getContext('2d');
            var yaziTipi = '600 ' + boyut + 'px "Segoe UI", Arial, sans-serif';
            ctx.font = yaziTipi;
            var genislik = Math.ceil(ctx.measureText(metin).width) + boyut;
            var yukseklik = Math.ceil(boyut * 1.6);
            tuval.width = genislik;
            tuval.height = yukseklik;
            ctx.font = yaziTipi;
            if (dolgu !== 'transparent') {
                var r = yukseklik / 2;
                ctx.fillStyle = dolgu;
                ctx.beginPath();
                ctx.moveTo(r, 0); ctx.lineTo(genislik - r, 0); ctx.arc(genislik - r, r, r, -Math.PI / 2, Math.PI / 2);
                ctx.lineTo(r, yukseklik); ctx.arc(r, r, r, Math.PI / 2, Math.PI * 1.5); ctx.closePath();
                ctx.fill();
                if (secenek.cizgi) { ctx.strokeStyle = secenek.cizgi; ctx.lineWidth = 3; ctx.stroke(); }
            }
            ctx.fillStyle = yazi;
            ctx.textBaseline = 'middle';
            ctx.textAlign = 'center';
            ctx.fillText(metin, genislik / 2, yukseklik / 2 + 1);

            var doku = new THREE.CanvasTexture(tuval);
            doku.minFilter = THREE.LinearFilter;
            doku.encoding = THREE.sRGBEncoding;
            var malzeme = new THREE.SpriteMaterial({ map: doku, transparent: true, depthWrite: false });
            var sprite = new THREE.Sprite(malzeme);
            var olcek = secenek.olcek || 0.5;
            sprite.scale.set(genislik * olcek, yukseklik * olcek, 1);
            sprite.renderOrder = secenek.sira || 10;
            return sprite;
        }

        return {
            restrict: 'E',
            scope: {
                plan: '<',
                seciliMasaId: '<',
                masaSec: '&',
                rezerveEt: '&',
                iptalEt: '&',
                saltOkunur: '<',
                adina: '<'
            },
            template:
                '<div class="ofis-kat3b">' +
                '  <div class="ofis-kat3b-arac">' +
                '    <span class="ofis-satir" style="gap:4px;flex-wrap:wrap;">' +
                '      <button type="button" class="btn btn-default btn-sm" ng-class="{ active: mod === \'perspektif\' }" ng-click="gorunum(\'perspektif\')"><i class="fa fa-cube"></i> Perspektif</button>' +
                '      <button type="button" class="btn btn-default btn-sm" ng-class="{ active: mod === \'ust\' }" ng-click="gorunum(\'ust\')"><i class="fa fa-arrows"></i> Üstten</button>' +
                '      <button type="button" class="btn btn-default btn-sm" ng-class="{ active: mod === \'gez\' }" ng-click="gorunum(\'gez\')"><i class="fa fa-street-view"></i> İçeride gez</button>' +
                '      <button type="button" class="btn btn-default btn-sm" ng-click="masadanBak()" ng-disabled="!seciliMasaId" title="{{ seciliMasaId ? \'\' : \'Önce bir masa seçin\' }}"><i class="fa fa-desktop"></i> Seçili masadan bak</button>' +
                '    </span>' +
                '    <span class="ofis-satir" style="gap:4px;">' +
                '      <button type="button" class="btn btn-default btn-sm" ng-click="isimleriDegistir()"><i class="fa" ng-class="isimler ? \'fa-eye-slash\' : \'fa-user\'"></i> {{ isimler ? \'İsimleri gizle\' : \'İsimleri göster\' }}</button>' +
                '      <button type="button" class="btn btn-default btn-sm" ng-click="tamEkranDegistir()" ng-if="tamEkranDestekli"><i class="fa" ng-class="tamEkran ? \'fa-compress\' : \'fa-expand\'"></i> {{ tamEkran ? \'Tam ekrandan çık\' : \'Tam ekran\' }}</button>' +
                '    </span>' +
                '  </div>' +
                '  <div class="ofis-kat3b-sahne">' +
                '    <div class="ofis-kat3b-ipucu" ng-show="ipucu" ng-style="{ left: ipucu.x + \'px\', top: ipucu.y + \'px\' }">' +
                '      <strong>{{ ipucu.kod }}</strong><span>{{ ipucu.durum }}</span><span ng-if="ipucu.kisi"><i class="fa fa-user"></i> {{ ipucu.kisi }}</span>' +
                '    </div>' +
                '    <div class="ofis-kat3b-nisan" ng-show="mod === \'gez\' && kilitli"></div>' +
                '    <div class="ofis-kat3b-gez-bilgi" ng-show="mod === \'gez\' && kilitli && ipucu">{{ ipucu.kod }} · {{ ipucu.durum }}<span ng-if="ipucu.kisi"> · {{ ipucu.kisi }}</span> <em>(seçmek için tıklayın)</em></div>' +
                '    <div class="ofis-kat3b-kart" ng-if="kartGoster()">' +
                '      <div class="ofis-kat3b-kart-baslik">' +
                '        <span><strong>{{ kartMasa.MasaKodu }}</strong><small>{{ kartMasa.AlanAdi }}</small></span>' +
                '        <button type="button" class="close" ng-click="kartKapat()" title="Kapat">&times;</button>' +
                '      </div>' +
                '      <div class="ofis-kat3b-kart-durum"><i ng-style="{ \'background-color\': kartStil().dolgu, \'border-color\': kartStil().cizgi }"></i>{{ kartStil().etiket }}' +
                '        <span ng-if="kartMasa.Durum === \'DOLU\' && kartMasa.KullananAdSoyad"> · <i class="fa fa-user"></i> {{ kartMasa.KullananAdSoyad }}</span></div>' +
                '      <ul class="ofis-kat3b-kart-ihlal" ng-if="kartIhlaller().length">' +
                '        <li ng-repeat="i in kartIhlaller()"><strong>{{ i.Baslik }}</strong> {{ i.Mesaj }}</li>' +
                '      </ul>' +
                '      <div class="ofis-kat3b-kart-mesaj" ng-if="kartMesaj" ng-class="kartMesaj.tur"><i class="fa" ng-class="kartMesaj.tur === \'basari\' ? \'fa-check-circle\' : \'fa-exclamation-circle\'"></i> {{ kartMesaj.metin }}</div>' +
                '      <div class="ofis-kat3b-kart-not" ng-if="saltOkunur">{{ saltOkunur }}</div>' +
                '      <div class="ofis-kat3b-kart-aksiyon">' +
                '        <button type="button" class="btn btn-ofis btn-sm" ng-if="!saltOkunur && kartMasa.Secilebilir && kartMasa.Durum !== \'BENIM\'" ng-click="kartRezerve()" ng-disabled="kartBekliyor">' +
                '          <i class="fa" ng-class="kartBekliyor ? \'fa-circle-o-notch fa-spin\' : \'fa-check\'"></i> {{ rezerveMetni() }}</button>' +
                '        <button type="button" class="btn btn-danger btn-sm" ng-if="!saltOkunur && kartMasa.Durum === \'BENIM\' && kartMasa.RezervasyonId && !iptalOnay" ng-click="iptalSor(true)"><i class="fa fa-times"></i> Rezervasyonu iptal et</button>' +
                '        <span ng-if="iptalOnay" class="ofis-satir" style="gap:4px;">Emin misiniz? ' +
                '          <button type="button" class="btn btn-danger btn-sm" ng-click="kartIptal()" ng-disabled="kartBekliyor"><i class="fa" ng-class="kartBekliyor ? \'fa-circle-o-notch fa-spin\' : \'fa-check\'"></i> Evet, iptal et</button>' +
                '          <button type="button" class="btn btn-default btn-sm" ng-click="iptalSor(false)">Vazgeç</button></span>' +
                '        <button type="button" class="btn btn-default btn-sm" ng-if="mod === \'gez\'" ng-click="gezintiyeBasla($event)"><i class="fa fa-street-view"></i> Gezintiye devam</button>' +
                '      </div>' +
                '    </div>' +
                '    <div class="ofis-kat3b-perde" ng-show="mod === \'gez\' && !kilitli && !kartGoster()">' +
                '      <div>' +
                '        <h4><i class="fa fa-street-view"></i> {{ oturuyor ? \'Masadan bakış\' : \'Kat içinde gezinti\' }}</h4>' +
                '        <p><strong>Başlamak için tıklayın.</strong> Fareyle etrafa bakın, <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> veya ok tuşlarıyla yürüyün, <kbd>Shift</kbd> ile hızlanın.</p>' +
                '        <p>Ortadaki nişangâhı bir masaya getirip tıklayarak masayı seçebilirsiniz. Çıkmak için <kbd>Esc</kbd>.</p>' +
                '        <button type="button" class="btn btn-ofis btn-sm" ng-click="gezintiyeBasla($event)"><i class="fa fa-play"></i> Başla</button>' +
                '        <button type="button" class="btn btn-default btn-sm" ng-click="gorunum(\'perspektif\')">Gezintiden çık</button>' +
                '      </div>' +
                '    </div>' +
                '    <div class="ofis-bos-durum" ng-if="webglYok" style="padding:60px 20px;"><h4>3B görünüm bu tarayıcıda açılamadı</h4><p>Tarayıcınız WebGL desteklemiyor. Kat planı görünümünü kullanabilirsiniz.</p></div>' +
                '  </div>' +
                '  <div class="ofis-kat3b-lejant">' +
                '    <span ng-repeat="l in lejant"><i ng-style="{ \'background-color\': l.dolgu, \'border-color\': l.cizgi }"></i>{{ l.etiket }}</span>' +
                '    <span><i style="background-color:#1f5493;border-color:#0d2647;"></i>Seçili</span>' +
                '  </div>' +
                '</div>',
            link: function (scope, element) {
                var THREE = $window.THREE;
                var kok = element[0].querySelector('.ofis-kat3b');
                var sahneKutusu = element[0].querySelector('.ofis-kat3b-sahne');
                var aracCubugu = element[0].querySelector('.ofis-kat3b-arac');
                var lejantKutusu = element[0].querySelector('.ofis-kat3b-lejant');

                scope.isimler = true;
                scope.ipucu = null;
                scope.mod = 'perspektif';
                scope.kilitli = false;
                scope.oturuyor = false;
                scope.tamEkran = false;
                scope.tamEkranDestekli = !!(kok.requestFullscreen || kok.webkitRequestFullscreen);
                scope.kartMasa = null;
                scope.kartMesaj = null;
                scope.kartKapali = false;
                scope.lejant = (stiller.LejantSirasi || []).map(function (k) { return masaStili(k); });

                if (!THREE || !THREE.OrbitControls || !webglVarMi()) {
                    scope.webglYok = true;
                    return;
                }

                // Renkler sRGB kabul edilir ve dogru donusturulur (r147).
                if (THREE.ColorManagement) { THREE.ColorManagement.legacyMode = false; }

                var renderer = new THREE.WebGLRenderer({ antialias: true });
                renderer.setPixelRatio(Math.min($window.devicePixelRatio || 1, 2));
                renderer.shadowMap.enabled = true;
                renderer.shadowMap.type = THREE.PCFSoftShadowMap;
                renderer.outputEncoding = THREE.sRGBEncoding;
                renderer.toneMapping = THREE.ACESFilmicToneMapping;
                renderer.toneMappingExposure = 1.05;
                sahneKutusu.appendChild(renderer.domElement);

                var doku = dokulariOlustur(THREE);
                var sahne = new THREE.Scene();
                sahne.background = doku.gokyuzu;
                sahne.fog = new THREE.Fog(0xdfe7ef, 3500, 20000);

                var kamera = new THREE.PerspectiveCamera(42, 1, 2, 30000);
                var kontrol = new THREE.OrbitControls(kamera, renderer.domElement);
                kontrol.enableDamping = true;
                kontrol.dampingFactor = 0.08;
                kontrol.maxPolarAngle = Math.PI * 0.49;
                kontrol.minDistance = 40;
                kontrol.maxDistance = 4500;

                var yuru = THREE.PointerLockControls ? new THREE.PointerLockControls(kamera, renderer.domElement) : null;

                /* Isiklar: gok + gunes (golgeli) + ic mekan dolgu isigi */
                var gok = new THREE.HemisphereLight(0xdbeafe, 0x8b7d6b, 0.85);
                sahne.add(gok);
                var gunes = new THREE.DirectionalLight(0xfff1dc, 1.35);
                gunes.castShadow = true;
                gunes.shadow.mapSize.set(2048, 2048);
                gunes.shadow.bias = -0.0004;
                gunes.shadow.normalBias = 0.6;
                sahne.add(gunes);
                sahne.add(gunes.target);
                var dolgu = new THREE.AmbientLight(0xffffff, 0.25);
                sahne.add(dolgu);

                var disDunya = null;          // gokyuzu altindaki sehir (bir kez kurulur)
                var katGrubu = null;          // plan degisince yeniden kurulur
                var tiklanabilir = [];        // masa tablalari (raycast)
                var engeller = [];            // yururken gecilmeyen nesneler
                var masaNesneleri = {};       // masaId -> { tabla, isaretMlz, stil, masa, sandalye }
                var isimEtiketleri = [];
                var etiketler = [];           // bolge / oda etiketleri (gezintide gizlenir)
                var tabelaGrubu = null;       // yon tabelalari (yalnizca gezintide)
                var planBoyut = { w: 1000, h: 700 };
                var girisNoktasi = null;
                var seciliIsaret = null;
                var animasyon = null;
                var yokEdildi = false;

                var G = {
                    kutu: new THREE.BoxGeometry(1, 1, 1),
                    silindir: new THREE.CylinderGeometry(0.5, 0.5, 1, 20),
                    kure: new THREE.SphereGeometry(0.5, 20, 14),
                    isaret: new THREE.ConeGeometry(9, 20, 20)
                };

                var malzemeOnbellek = {};
                function malzeme(renk, secenek) {
                    secenek = secenek || {};
                    var anahtar = renk + '|' + JSON.stringify(secenek, function (k, v) { return k === 'map' ? (v && v.uuid) : v; });
                    if (!secenek.yeni && malzemeOnbellek[anahtar]) { return malzemeOnbellek[anahtar]; }
                    var m = new THREE.MeshStandardMaterial({
                        color: new THREE.Color(renk),
                        roughness: secenek.puruz != null ? secenek.puruz : 0.85,
                        metalness: secenek.metal || 0,
                        map: secenek.map || null,
                        transparent: !!secenek.saydam, opacity: secenek.saydam || 1,
                        depthWrite: !secenek.saydam
                    });
                    if (!secenek.yeni) { malzemeOnbellek[anahtar] = m; }
                    return m;
                }

                /** Doku tekrar sayisi boyuta bagli oldugu icin her zemin icin ayri malzeme. */
                function dokuluMalzeme(d, w, h, metreBasina, renk) {
                    var kopya = d.clone();
                    kopya.needsUpdate = true;
                    kopya.repeat.set(Math.max(w / (metreBasina * M), 0.2), Math.max(h / (metreBasina * M), 0.2));
                    return new THREE.MeshStandardMaterial({ color: new THREE.Color(renk || '#ffffff'), map: kopya, roughness: 0.92 });
                }

                /** Kutu: (x, y) sol ust kose, (w, h) plan boyutu; taban ve yukseklik dikey. */
                function kutu(grup, x, y, w, h, yukseklik, taban, mlz, aci, golgeAt) {
                    var m = new THREE.Mesh(G.kutu, mlz);
                    m.scale.set(Math.max(w, 0.3), Math.max(yukseklik, 0.3), Math.max(h, 0.3));
                    m.position.set(x + w / 2, taban + yukseklik / 2, y + h / 2);
                    if (aci) {
                        // Plan acisi ogenin merkezi etrafinda
                        m.rotation.y = -aci * Math.PI / 180;
                    }
                    m.castShadow = !!golgeAt;
                    m.receiveShadow = true;
                    grup.add(m);
                    return m;
                }

                /** Merkezden kutu (mobilya icin). */
                function mkutu(grup, cx, cz, w, d, yukseklik, taban, mlz, golgeAt) {
                    return kutu(grup, cx - w / 2, cz - d / 2, w, d, yukseklik, taban, mlz, 0, golgeAt);
                }

                function silindir(grup, cx, cz, r, yukseklik, taban, mlz, golgeAt) {
                    var m = new THREE.Mesh(G.silindir, mlz);
                    m.scale.set(r * 2, yukseklik, r * 2);
                    m.position.set(cx, taban + yukseklik / 2, cz);
                    m.castShadow = !!golgeAt;
                    m.receiveShadow = true;
                    grup.add(m);
                    return m;
                }

                function kure(grup, cx, cy, cz, r, mlz) {
                    var m = new THREE.Mesh(G.kure, mlz);
                    m.scale.set(r * 2, r * 2, r * 2);
                    m.position.set(cx, cy, cz);
                    m.castShadow = true;
                    grup.add(m);
                    return m;
                }

                /** Ortak (onbellekteki) malzeme ve dokulara dokunmadan, nesneye ozel olanlari serbest birakir. */
                function temizle(nesne) {
                    var ortakMalzeme = Object.keys(malzemeOnbellek).map(function (k) { return malzemeOnbellek[k]; });
                    var ortakDoku = Object.keys(doku).map(function (k) { return doku[k]; });
                    nesne.traverse(function (o) {
                        if (o.material) {
                            (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (mt) {
                                if (ortakMalzeme.indexOf(mt) >= 0) { return; }
                                if (mt.map && ortakDoku.indexOf(mt.map) < 0) { mt.map.dispose(); }
                                mt.dispose();
                            });
                        }
                        if (o.geometry && !ortakGeometriMi(o.geometry)) { o.geometry.dispose(); }
                    });
                }

                function ortakGeometriMi(g) {
                    for (var k in G) { if (G[k] === g) { return true; } }
                    return false;
                }

                /* ------------------------------ Mobilya ------------------------------ */

                /** Ofis sandalyesi; yon: +1 masanin +z tarafinda (masaya -z yonunde bakar), -1 tersi. */
                function sandalye(grup, cx, cz, yon, renk) {
                    var siyah = malzeme('#2b2f36', { puruz: 0.6 });
                    var kumas = malzeme(renk || '#3b4656', { puruz: 0.95 });
                    silindir(grup, cx, cz, 0.3 * M, 0.06 * M, 0.05 * M, siyah, false);          // ayak yildizi (sadelestirilmis)
                    silindir(grup, cx, cz, 0.03 * M, OTURMA_YUKSEKLIK - 0.08 * M, 0.08 * M, siyah, false); // amortisor
                    mkutu(grup, cx, cz, 0.48 * M, 0.46 * M, 0.08 * M, OTURMA_YUKSEKLIK - 0.04 * M, kumas, true); // oturak
                    mkutu(grup, cx, cz + yon * 0.24 * M, 0.46 * M, 0.06 * M, 0.55 * M, OTURMA_YUKSEKLIK + 0.08 * M, kumas, true); // sirt
                }

                /** Oturan kisi (sadelestirilmis): govde, bas, kollar masaya uzanir. */
                function oturanKisi(grup, cx, cz, yon, renk) {
                    var giysi = malzeme(renk, { puruz: 0.9 });
                    var ten = malzeme('#e0b48f', { puruz: 0.7 });
                    var sac = malzeme('#3a2a20', { puruz: 0.9 });
                    var pantolon = malzeme('#2f3542', { puruz: 0.9 });
                    var gz = cz + yon * 0.05 * M;
                    mkutu(grup, cx, gz - yon * 0.18 * M, 0.36 * M, 0.42 * M, 0.14 * M, OTURMA_YUKSEKLIK + 0.04 * M, pantolon, true); // uyluklar
                    mkutu(grup, cx, gz - yon * 0.4 * M, 0.34 * M, 0.12 * M, OTURMA_YUKSEKLIK, 0, pantolon, true);                  // bacaklar
                    mkutu(grup, cx, gz, 0.4 * M, 0.24 * M, 0.58 * M, OTURMA_YUKSEKLIK + 0.12 * M, giysi, true);                    // govde
                    kure(grup, cx, OTURMA_YUKSEKLIK + 0.86 * M, gz - yon * 0.02 * M, 0.11 * M, ten);                              // bas
                    kure(grup, cx, OTURMA_YUKSEKLIK + 0.9 * M, gz + yon * 0.01 * M, 0.105 * M, sac);                              // sac
                    mkutu(grup, cx - 0.24 * M, gz - yon * 0.2 * M, 0.08 * M, 0.42 * M, 0.08 * M, MASA_YUKSEKLIK + 0.02 * M, giysi, true); // kollar
                    mkutu(grup, cx + 0.24 * M, gz - yon * 0.2 * M, 0.08 * M, 0.42 * M, 0.08 * M, MASA_YUKSEKLIK + 0.02 * M, giysi, true);
                }

                function bitki(grup, cx, cz, olcek) {
                    olcek = olcek || 1;
                    silindir(grup, cx, cz, 0.22 * M * olcek, 0.45 * M * olcek, 0, malzeme('#e7e2da', { puruz: 0.6 }), true);
                    var yaprak = malzeme('#3f7d4a', { puruz: 0.9 });
                    var yaprak2 = malzeme('#4f9a5b', { puruz: 0.9 });
                    kure(grup, cx, 0.85 * M * olcek, cz, 0.32 * M * olcek, yaprak);
                    kure(grup, cx + 0.15 * M * olcek, 1.05 * M * olcek, cz - 0.08 * M * olcek, 0.24 * M * olcek, yaprak2);
                    kure(grup, cx - 0.14 * M * olcek, 1.1 * M * olcek, cz + 0.1 * M * olcek, 0.22 * M * olcek, yaprak);
                }

                /* ------------------------------ Dis dunya: 36. kattan sehir ------------------------------ */

                function disDunyaKur() {
                    if (disDunya) { sahne.remove(disDunya); temizle(disDunya); }
                    disDunya = new THREE.Group();
                    var cx = planBoyut.w / 2, cz = planBoyut.h / 2;
                    var zemin = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000), new THREE.MeshStandardMaterial({ color: new THREE.Color('#8f9a8a'), roughness: 1 }));
                    zemin.rotation.x = -Math.PI / 2;
                    zemin.position.set(cx, -KAT_YUKSEKLIGI, cz);
                    disDunya.add(zemin);
                    var deniz = new THREE.Mesh(new THREE.PlaneGeometry(9000, 60000), new THREE.MeshStandardMaterial({ color: new THREE.Color('#4f7fa6'), roughness: 0.3, metalness: 0.1 }));
                    deniz.rotation.x = -Math.PI / 2;
                    deniz.position.set(cx - 9000, -KAT_YUKSEKLIGI + 2, cz);  // batida Bogaz
                    disDunya.add(deniz);

                    var binaRenk = ['#9aa7b4', '#b7bec6', '#8a96a3', '#c9c3b8', '#a5afb9', '#7f8c99'];
                    var tohum = 7;
                    function rast() { tohum = (tohum * 16807) % 2147483647; return tohum / 2147483647; }
                    for (var i = 0; i < 420; i++) {
                        var aci = rast() * Math.PI * 2;
                        var uzak = 4500 + rast() * 14000;
                        var bx = cx + Math.cos(aci) * uzak, bz = cz + Math.sin(aci) * uzak;
                        if (bx < cx - 4300) { continue; }                     // denizde bina yok
                        // 36. kattan bakis: binalarin cogu asagida, az sayida gokdelen
                        var yuk = KAT_YUKSEKLIGI * (rast() < 0.06 ? 0.8 + rast() * 0.5 : 0.08 + rast() * 0.4);
                        var gen = 250 + rast() * 600;
                        var b = new THREE.Mesh(G.kutu, malzeme(binaRenk[i % binaRenk.length], { puruz: 0.7 }));
                        b.scale.set(gen, yuk, 300 + rast() * 700);
                        b.position.set(bx, -KAT_YUKSEKLIGI + yuk / 2, bz);
                        disDunya.add(b);
                    }
                    sahne.add(disDunya);
                }

                /* ------------------------------ Kati kur ------------------------------ */

                function kur(plan) {
                    if (katGrubu) { sahne.remove(katGrubu); temizle(katGrubu); }
                    katGrubu = new THREE.Group();
                    tiklanabilir = [];
                    engeller = [];
                    masaNesneleri = {};
                    isimEtiketleri = [];
                    etiketler = [];
                    seciliIsaret = null;
                    scope.ipucu = null;
                    if (!plan || !plan.Bina) { return; }

                    var W = plan.Bina.PlanGenislik || 1000;
                    var H = plan.Bina.PlanYukseklik || 700;
                    var boyutDegisti = planBoyut.w !== W || planBoyut.h !== H || !disDunya;
                    planBoyut = { w: W, h: H };
                    if (boyutDegisti) { disDunyaKur(); }

                    // Doseme (halı) ve beton plak kenari
                    kutu(katGrubu, -10, -10, W + 20, H + 20, 0.4 * M, -0.4 * M, malzeme('#9ca3af', { puruz: 0.9 }), 0, false);
                    kutu(katGrubu, 0, 0, W, H, 0.5, 0, dokuluMalzeme(doku.hali, W, H, 2), 0, false);

                    // Bolgeler: calisma alanlari hali (renk tonuyla), sosyal / koridor karo
                    (plan.AlanListesi || []).forEach(function (alan) {
                        var st = (stiller.ALAN || {})[alan.AlanTuru] || (stiller.ALAN || {}).CALISMA || { dolgu: '#f8fafc' };
                        var mlz = alan.AlanTuru === 'SOSYAL' ? dokuluMalzeme(doku.parke, alan.Genislik, alan.Yukseklik, 2.5)
                            : (alan.AlanTuru === 'KORIDOR' || alan.AlanTuru === 'CEKIRDEK') ? dokuluMalzeme(doku.karo, alan.Genislik, alan.Yukseklik, 1.2)
                                : dokuluMalzeme(doku.hali, alan.Genislik, alan.Yukseklik, 2, alan.AlanTuru === 'TOPLANTI' ? '#c7d2fe' : alan.AlanTuru === 'KISITLI' ? '#fecaca' : '#ffffff');
                        kutu(katGrubu, alan.X, alan.Y, alan.Genislik, alan.Yukseklik, 0.4, 0.5, mlz, 0, false);
                        if (alan.AlanAdi) {
                            var e = etiketOlustur(THREE, alan.AlanAdi, { boyut: 30, dolgu: 'rgba(255,255,255,0.75)', yazi: st.yazi || '#475569', olcek: 0.5, sira: 5 });
                            e.position.set(alan.X + alan.Genislik / 2, 2.2 * M, alan.Y + 16);
                            e.userData.ustOlcek = e.scale.clone();
                            katGrubu.add(e);
                            etiketler.push(e);
                        }
                        // Calisma alanlarinin koselerine bitki
                        if (alan.AlanTuru === 'CALISMA' || alan.AlanTuru === 'SOSYAL') {
                            bitki(katGrubu, alan.X + 0.5 * M, alan.Y + alan.Yukseklik - 0.5 * M, 1);
                        }
                        if (alan.AlanAdi && alan.AlanAdi.indexOf('Giriş') >= 0) {
                            girisNoktasi = { x: alan.X + alan.Genislik / 2, z: alan.Y + alan.Yukseklik / 2 };
                        }
                    });

                    var duvarMlz = malzeme('#ffffff', { map: doku.siva, puruz: 0.95 });
                    var duvarUst = malzeme('#475569', { puruz: 0.8 });
                    var camMlz = malzeme('#a5d8f3', { saydam: 0.22, puruz: 0.05, metal: 0.1 });
                    var cerceve = malzeme('#3f4752', { puruz: 0.5, metal: 0.3 });

                    // Kroki ogeleri
                    (plan.ElemanListesi || []).filter(function (e) { return e.Gorunur !== false; }).forEach(function (e) {
                        var tanim = (stiller.KROKI || {})[e.ElemanTuru] || {};
                        var ozel = {};
                        try { ozel = e.Stil ? JSON.parse(e.Stil) : {}; } catch (h) { ozel = {}; }
                        var renk = ozel.dolgu || tanim.dolgu || '#e2e8f0';
                        var m;
                        switch (e.ElemanTuru) {
                            case 'DUVAR':
                                m = kutu(katGrubu, e.X, e.Y, e.Genislik, e.Yukseklik, DUVAR_YUKSEKLIK, 0, duvarMlz, e.Aci, true);
                                engeller.push(m);
                                kutu(katGrubu, e.X, e.Y, e.Genislik, e.Yukseklik, 0.6, DUVAR_YUKSEKLIK, duvarUst, e.Aci, false); // ustten okunurluk icin koyu kapak
                                break;
                            case 'PENCERE':
                                // Cam cephe: alt ve ust cerceve + cam
                                kutu(katGrubu, e.X, e.Y, e.Genislik, e.Yukseklik, 0.12 * M, 0, cerceve, e.Aci, false);
                                kutu(katGrubu, e.X, e.Y, e.Genislik, e.Yukseklik, 0.12 * M, DUVAR_YUKSEKLIK - 0.12 * M, cerceve, e.Aci, false);
                                m = kutu(katGrubu, e.X, e.Y, e.Genislik, e.Yukseklik, DUVAR_YUKSEKLIK - 0.24 * M, 0.12 * M, camMlz, e.Aci, false);
                                m.userData.pencere = true;
                                engeller.push(m);
                                break;
                            case 'KAPI':
                                kutu(katGrubu, e.X, e.Y, e.Genislik, e.Yukseklik, 0.8, 0.5, malzeme('#8b6b4a', { puruz: 0.6 }), e.Aci, false);
                                break;
                            case 'ASANSOR':
                                kutu(katGrubu, e.X, e.Y, e.Genislik, e.Yukseklik, 0.6, 0.5, malzeme('#b8bec6', { puruz: 0.35, metal: 0.6 }), e.Aci, false);
                                break;
                            case 'MERDIVEN':
                                kutu(katGrubu, e.X, e.Y, e.Genislik, e.Yukseklik, 0.6, 0.5, malzeme('#cfd3d8', { puruz: 0.8 }), e.Aci, false);
                                break;
                            case 'MUTFAK':
                                kutu(katGrubu, e.X, e.Y, e.Genislik, e.Yukseklik, 0.6, 0.5, dokuluMalzeme(doku.karo, e.Genislik, e.Yukseklik, 0.9), e.Aci, false);
                                break;
                            case 'TERAS':
                                kutu(katGrubu, e.X, e.Y, e.Genislik, e.Yukseklik, 0.6, 0.5, dokuluMalzeme(doku.parke, e.Genislik, e.Yukseklik, 2, '#d9c7ad'), e.Aci, false);
                                break;
                            case 'METIN':
                                if (e.Etiket) {
                                    var t = etiketOlustur(THREE, e.Etiket, { boyut: 26, dolgu: 'transparent', yazi: '#334155', olcek: 0.45, sira: 6 });
                                    t.position.set(e.X + e.Genislik / 2, 1.2, e.Y + e.Yukseklik / 2);
                                    katGrubu.add(t);
                                }
                                break;
                            default: // ODA, KORIDOR, WC, KAPALI_ALAN ...: zemin
                                if (renk !== 'transparent') {
                                    kutu(katGrubu, e.X, e.Y, e.Genislik, e.Yukseklik, 0.5, 0.6, malzeme(renk, { puruz: 0.9 }), e.Aci, false);
                                }
                        }
                    });

                    // Toplanti odalari: cam bolme, toplanti masasi ve kapasite kadar sandalye
                    (plan.OdaListesi || []).forEach(function (oda) {
                        var x = oda.X, y = oda.Y, w = oda.Genislik, h = oda.Yukseklik, cx = x + w / 2, cz = y + h / 2;
                        var bolme = malzeme(oda.Kapali ? '#fca5a5' : '#bae6fd', { saydam: 0.2, puruz: 0.05 });
                        var k = 0.06 * M;
                        [[x, y, w, k], [x, y + h - k, w, k], [x, y, k, h], [x + w - k, y, k, h]].forEach(function (p) {
                            engeller.push(kutu(katGrubu, p[0], p[1], p[2], p[3], DUVAR_YUKSEKLIK - 0.1 * M, 0, bolme, 0, false));
                            kutu(katGrubu, p[0], p[1], p[2], p[3], 0.08 * M, DUVAR_YUKSEKLIK - 0.18 * M, cerceve, 0, false);
                        });
                        var tw = Math.max(w * 0.55, 1.2 * M), td = Math.max(h * 0.34, 0.9 * M);
                        var tabla = malzeme('#ffffff', { map: doku.ahsap, puruz: 0.55 });
                        mkutu(katGrubu, cx, cz, tw, td, 0.05 * M, MASA_YUKSEKLIK - 0.05 * M, tabla, true);
                        mkutu(katGrubu, cx, cz, tw * 0.2, td * 0.4, MASA_YUKSEKLIK - 0.05 * M, 0, malzeme('#3f4752', { puruz: 0.5 }), true);
                        // sandalyeler masanin iki uzun kenarina
                        var adet = Math.max(2, Math.min(oda.Kapasite || 4, 14));
                        var kenarBasi = Math.ceil(adet / 2);
                        for (var i = 0; i < adet; i++) {
                            var ust = i < kenarBasi;
                            var sira = ust ? i : i - kenarBasi;
                            var sayi = ust ? kenarBasi : adet - kenarBasi;
                            var sx = cx - tw / 2 + tw * (sira + 0.5) / sayi;
                            sandalye(katGrubu, sx, ust ? cz - td / 2 - 0.35 * M : cz + td / 2 + 0.35 * M, ust ? -1 : 1, '#334155');
                        }
                        // duvardaki ekran
                        mkutu(katGrubu, cx, y + 0.12 * M, Math.min(1.9 * M, w * 0.5), 0.05 * M, 1.1 * M, 0.9 * M, malzeme('#111827', { puruz: 0.3 }), false);
                        var e = etiketOlustur(THREE, oda.OdaAdi + ' · ' + oda.Kapasite + ' kişi', { boyut: 26, dolgu: 'rgba(239,246,255,0.95)', yazi: '#1d4ed8', cizgi: '#bfdbfe', olcek: 0.45, sira: 8 });
                        e.position.set(cx, DUVAR_YUKSEKLIK + 12, cz);
                        e.userData.ustOlcek = e.scale.clone();
                        katGrubu.add(e);
                        etiketler.push(e);
                        odaLevhalari(oda, x, y, w, h);
                    });

                    // Masalar (X, Y merkez). Sandalye tarafi: karsisinda (+z) baska masa varsa ters tarafa.
                    var masalar = plan.MasaListesi || [];
                    var tablaMlzTemel = malzeme('#ffffff', { map: doku.ahsap, puruz: 0.55 });
                    var ayakMlz = malzeme('#cfd4da', { puruz: 0.4, metal: 0.5 });
                    var ekranMlz = malzeme('#16181d', { puruz: 0.35 });
                    var ekranYuz = malzeme('#2a4a6b', { puruz: 0.2 });

                    // Pencere kenari: masanin bir tarafinda (arada baska masa olmadan) 4 m icinde cam cephe varsa ve
                    // sandalyeye yer kaliyorsa (en az 70 cm) sandalye cam tarafina konur; kisi sirtini cama verip ice bakar.
                    katGrubu.updateMatrixWorld(true);
                    var duvarVeCam = engeller.slice();
                    var camIsini = new THREE.Raycaster();
                    function pencereTarafi(masa, aci, w, h) {
                        var secilen = 0, enYakin = Infinity;
                        [1, -1].forEach(function (taraf) {
                            var d = new THREE.Vector3(Math.sin(aci) * taraf, 0, Math.cos(aci) * taraf);
                            camIsini.set(new THREE.Vector3(masa.X, 0.6 * M, masa.Y), d);
                            camIsini.far = h / 2 + 4 * M;
                            var vurus = camIsini.intersectObjects(duvarVeCam, false)[0];
                            if (!vurus || !vurus.object.userData.pencere) { return; }
                            if (vurus.distance - h / 2 < 0.7 * M) { return; }
                            var aradaMasa = masalar.some(function (o) {
                                if (o === masa) { return false; }
                                var dx = o.X - masa.X, dz = o.Y - masa.Y;
                                var ileri = dx * d.x + dz * d.z, yan = Math.abs(dx * d.z - dz * d.x);
                                return ileri > 0 && ileri < vurus.distance && yan < w / 2;
                            });
                            if (!aradaMasa && vurus.distance < enYakin) { enYakin = vurus.distance; secilen = taraf; }
                        });
                        return secilen;
                    }

                    masalar.forEach(function (masa) {
                        var pw = masa.Genislik || 48, ph = masa.Yukseklik || 28;
                        // Masanin uzun kenari yerel x ekseni olur; planda dikey duran masa (ph > pw) 90 derece cevrilir.
                        var dikey = ph > pw;
                        var w = dikey ? ph : pw, h = dikey ? pw : ph;
                        // Sandalye uzun kenarin onune; pencere kenarinda cam tarafina, degilse o tarafta bitisik masa varsa (karsilikli dizilim) arka tarafa.
                        var onundeMasaVar = masalar.some(function (o) {
                            if (o === masa) { return false; }
                            return dikey
                                ? Math.abs(o.Y - masa.Y) < w / 2 && o.X > masa.X && o.X - masa.X <= h + 10
                                : Math.abs(o.X - masa.X) < w / 2 && o.Y > masa.Y && o.Y - masa.Y <= h + 10;
                        });
                        var grupAci = (dikey ? Math.PI / 2 : 0) - (masa.Aci || 0) * Math.PI / 180;
                        var camTarafi = pencereTarafi(masa, grupAci, w, h);
                        var yon = camTarafi !== 0 ? camTarafi : (onundeMasaVar ? -1 : 1);
                        var st = masa.BolgeKapali ? { dolgu: '#e2e8f0', cizgi: '#cbd5e1' } : masaStili(masa.Durum);

                        var grup = new THREE.Group();
                        grup.position.set(masa.X, 0, masa.Y);
                        grup.rotation.y = grupAci;

                        // Durum isareti: masanin altinda zeminde renkli plaka (ustten ve iceriden okunur)
                        var isaretMlz = new THREE.MeshStandardMaterial({ color: new THREE.Color(st.cizgi), roughness: 0.7, transparent: true, opacity: 0.55, depthWrite: false });
                        mkutu(grup, 0, yon * 0.18 * M, w + 6, h + 0.55 * M, 0.4, 1.0, isaretMlz, false);

                        // Ayaklar + tabla
                        mkutu(grup, -w / 2 + 2, 0, 1.6, h - 4, MASA_YUKSEKLIK, 0, ayakMlz, true);
                        mkutu(grup, w / 2 - 2, 0, 1.6, h - 4, MASA_YUKSEKLIK, 0, ayakMlz, true);
                        var tablaMlz = tablaMlzTemel.clone();
                        var tabla = mkutu(grup, 0, 0, w, h, 0.04 * M, MASA_YUKSEKLIK - 0.04 * M, tablaMlz, true);
                        tabla.userData.masa = masa;
                        // Tabla kenarinda durum seridi
                        var serit = mkutu(grup, 0, yon * (h / 2 - 0.6), w, 1.2, 0.045 * M, MASA_YUKSEKLIK - 0.042 * M, malzeme(st.cizgi, { puruz: 0.5 }), false);
                        serit.userData.masa = masa;
                        // Monitor + klavye (monitor sandalyenin karsi kenarinda)
                        var mz = -yon * (h / 2 - 0.12 * M);
                        mkutu(grup, 0, mz, 0.06 * M, 0.06 * M, 0.14 * M, MASA_YUKSEKLIK, ekranMlz, false);
                        mkutu(grup, 0, mz, 0.6 * M, 0.03 * M, 0.36 * M, MASA_YUKSEKLIK + 0.12 * M, ekranMlz, true);
                        mkutu(grup, 0, mz + yon * 0.017 * M, 0.56 * M, 0.005 * M, 0.32 * M, MASA_YUKSEKLIK + 0.14 * M, masa.Durum === 'DOLU' || masa.Durum === 'BENIM' ? ekranYuz : ekranMlz, false);
                        mkutu(grup, 0, yon * 0.1 * M, 0.44 * M, 0.15 * M, 0.02 * M, MASA_YUKSEKLIK, malzeme('#d1d5db', { puruz: 0.6 }), false);

                        // Sandalye
                        var sz = yon * (h / 2 + 0.32 * M);
                        sandalye(grup, 0, sz, yon);

                        // Dolu / sizin: oturan kisi + isim
                        if (!masa.BolgeKapali && (masa.Durum === 'DOLU' || masa.Durum === 'BENIM')) {
                            oturanKisi(grup, 0, sz, yon, masa.Durum === 'BENIM' ? '#0d9488' : ['#475569', '#7c3aed', '#b45309', '#1d4ed8', '#be123c'][masa.Id % 5]);
                            var ad = masa.Durum === 'BENIM' ? 'Siz' : (masa.KullananAdSoyad || 'Dolu');
                            var isim = etiketOlustur(THREE, ad, {
                                boyut: 26, olcek: 0.42, sira: 20,
                                dolgu: masa.Durum === 'BENIM' ? 'rgba(204,251,241,0.96)' : 'rgba(255,255,255,0.94)',
                                yazi: masa.Durum === 'BENIM' ? '#115e59' : '#334155',
                                cizgi: masa.Durum === 'BENIM' ? '#0d9488' : '#cbd5e1'
                            });
                            var ip = new THREE.Vector3(0, 1.75 * M, sz).applyEuler(grup.rotation).add(grup.position);
                            isim.position.copy(ip);
                            isim.visible = scope.isimler;
                            isim.userData.ustOlcek = isim.scale.clone();
                            katGrubu.add(isim);
                            isimEtiketleri.push(isim);
                        }

                        katGrubu.add(grup);
                        if (!masa.BolgeKapali) { tiklanabilir.push(tabla, serit); }
                        engeller.push(tabla);
                        masaNesneleri[masa.Id] = { tabla: tabla, tablaMlz: tablaMlz, isaretMlz: isaretMlz, stil: st, masa: masa, grup: grup, sandalyeZ: sz, yon: yon, derinlik: h };
                    });

                    sahne.add(katGrubu);

                    // Gunes ve golge kutusu plana gore (ogleden sonra, guneybati)
                    var cx = W / 2, cz = H / 2, r = Math.max(W, H);
                    gunes.position.set(cx - r * 0.7, r * 1.1, cz + r * 0.5);
                    gunes.target.position.set(cx, 0, cz);
                    var sc = gunes.shadow.camera;
                    sc.left = -r * 0.8; sc.right = r * 0.8; sc.top = r * 0.8; sc.bottom = -r * 0.8;
                    sc.near = 10; sc.far = r * 4;
                    sc.updateProjectionMatrix();

                    if (!girisNoktasi) { girisNoktasi = { x: W / 2, z: H * 0.75 }; }
                    tabelalariKur(plan);
                    seciliGuncelle();
                    etiketOlcekle();
                }

                /* ------------------------------ Oda levhalari ve yon tabelalari ------------------------------ */

                function tabelaDokusu(cizici, en, boy) {
                    var t = document.createElement('canvas');
                    t.width = en; t.height = boy;
                    cizici(t.getContext('2d'), en, boy);
                    var d = new THREE.CanvasTexture(t);
                    d.encoding = THREE.sRGBEncoding;
                    d.anisotropy = 4;
                    return d;
                }

                /** Toplanti odasinin dort cam duvarinin disina isim levhasi (2,1 m yukseklikte). */
                function odaLevhalari(oda, x, y, w, h) {
                    var metin = oda.OdaAdi + ' · ' + oda.Kapasite + ' kişi';
                    var d = tabelaDokusu(function (c, en, boy) {
                        c.fillStyle = '#ffffff'; c.fillRect(0, 0, en, boy);
                        c.fillStyle = '#1f5493'; c.fillRect(0, 0, 14, boy);
                        c.fillStyle = '#0f172a'; c.font = '700 60px "Segoe UI", Arial, sans-serif'; c.textBaseline = 'middle';
                        c.fillText(oda.OdaAdi, 40, boy / 2 + 2);
                    }, 512, 160);
                    var mlz = new THREE.MeshStandardMaterial({ map: d, roughness: 0.5 });
                    var lw = 1.1 * M, lh = lw * 160 / 512, ust = 2.1 * M, pay = 0.08 * M;
                    [
                        { px: x + w / 2, pz: y - pay, ry: Math.PI },          // kuzey yuzu disa (-z)
                        { px: x + w / 2, pz: y + h + pay, ry: 0 },            // guney (+z)
                        { px: x - pay, pz: y + h / 2, ry: -Math.PI / 2 },     // bati (-x)
                        { px: x + w + pay, pz: y + h / 2, ry: Math.PI / 2 }   // dogu (+x)
                    ].forEach(function (k) {
                        var levha = new THREE.Mesh(new THREE.PlaneGeometry(lw, lh), mlz);
                        levha.position.set(k.px, ust, k.pz);
                        levha.rotation.y = k.ry;
                        levha.name = metin;
                        katGrubu.add(levha);
                    });
                }

                /** Alan adi tabelasi: koyu zemin, ortada beyaz yazi. Tabela genisligi ada gore ayarlanir (ad kisaltilmaz). */
                function alanTabelasi(ad) {
                    var boy = 120, yaziTipi = '700 44px "Segoe UI", Arial, sans-serif';
                    var olcum = document.createElement('canvas').getContext('2d');
                    olcum.font = yaziTipi;
                    var en = Math.min(Math.max(Math.ceil(olcum.measureText(ad).width) + 90, 480), 1400);
                    return {
                        en: en, boy: boy,
                        doku: tabelaDokusu(function (c) {
                            c.fillStyle = '#16233d'; c.fillRect(0, 0, en, boy);
                            c.fillStyle = '#1f5493'; c.fillRect(0, boy - 10, en, 10);
                            c.font = yaziTipi;
                            c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle';
                            c.fillText(ad, en / 2, (boy - 10) / 2 + 2);
                        }, en, boy)
                    };
                }

                /** Calisma / koridor / sosyal alanlar ve girise tavandan asili, cift yuzlu, yalnizca alan adini gosteren tabela. */
                function tabelalariKur(plan) {
                    tabelaGrubu = new THREE.Group();
                    tabelaGrubu.visible = scope.mod === 'gez';
                    katGrubu.add(tabelaGrubu);

                    var cubukMlz = malzeme('#3f4752', { puruz: 0.5, metal: 0.4 });
                    (plan.AlanListesi || []).forEach(function (a) {
                        var giris = a.AlanAdi && a.AlanAdi.indexOf('Giriş') >= 0;
                        if (!a.AlanAdi || (['CALISMA', 'KORIDOR', 'SOSYAL'].indexOf(a.AlanTuru) < 0 && !giris)) { return; }
                        // Giris tabelasi kata girene donuk; diger alanlarda yuz alanin uzun ekseni boyunca
                        var yatay = giris ? false : a.Genislik >= a.Yukseklik;
                        var n = bosNokta(a.X + a.Genislik / 2, a.Y + a.Yukseklik / 2);
                        var ad = giris ? 'Giriş · Resepsiyon' : a.AlanAdi;

                        var t = alanTabelasi(ad);
                        var mlz = new THREE.MeshBasicMaterial({ map: t.doku });
                        var th = 0.32 * M, tw = th * t.en / t.boy;      // 32 cm yukseklik, en ada gore
                        var tabela = new THREE.Group();
                        tabela.position.set(n.x, 2.45 * M - th / 2, n.z);
                        tabela.rotation.y = yatay ? Math.PI / 2 : 0;     // yerel +z = yuz normali
                        var onYuz = new THREE.Mesh(new THREE.PlaneGeometry(tw, th), mlz);
                        onYuz.position.z = 0.6;
                        var arkaYuz = new THREE.Mesh(new THREE.PlaneGeometry(tw, th), mlz);
                        arkaYuz.position.z = -0.6;
                        arkaYuz.rotation.y = Math.PI;
                        tabela.add(onYuz, arkaYuz);
                        var govde = new THREE.Mesh(G.kutu, cubukMlz);
                        govde.scale.set(tw + 1.2, th + 1.2, 1.0);
                        tabela.add(govde);
                        [-tw * 0.38, tw * 0.38].forEach(function (cx) {
                            var cubuk = new THREE.Mesh(G.kutu, cubukMlz);
                            var uzunluk = DUVAR_YUKSEKLIK - 2.45 * M;
                            cubuk.scale.set(0.6, uzunluk + 1, 0.6);
                            cubuk.position.set(cx, th / 2 + uzunluk / 2, 0);
                            tabela.add(cubuk);
                        });
                        tabelaGrubu.add(tabela);
                    });
                }

                /* ------------------------------ Secili masa ------------------------------ */

                function seciliGuncelle() {
                    Object.keys(masaNesneleri).forEach(function (id) {
                        var n = masaNesneleri[id];
                        var secili = String(id) === String(scope.seciliMasaId);
                        n.tablaMlz.color.set(secili ? '#b9cfeb' : '#ffffff');
                        n.tablaMlz.emissive.set(secili ? '#1f5493' : '#000000');
                        n.tablaMlz.emissiveIntensity = secili ? 0.18 : 0;
                        n.isaretMlz.color.set(secili ? '#1f5493' : n.stil.cizgi);
                        n.isaretMlz.opacity = secili ? 0.85 : 0.55;
                    });
                    if (seciliIsaret) { katGrubu.remove(seciliIsaret); seciliIsaret = null; }
                    var s = masaNesneleri[scope.seciliMasaId];
                    if (s && katGrubu) {
                        seciliIsaret = new THREE.Mesh(G.isaret, malzeme('#1f5493', { puruz: 0.4 }));
                        seciliIsaret.rotation.x = Math.PI;
                        seciliIsaret.position.set(s.masa.X, 2.3 * M, s.masa.Y);
                        katGrubu.add(seciliIsaret);
                    }
                }

                /* ------------------------------ Gorunum modlari ------------------------------ */

                function etiketOlcekle() {
                    var iceride = scope.mod === 'gez';
                    isimEtiketleri.forEach(function (e) {
                        if (e.userData.ustOlcek) { e.scale.copy(e.userData.ustOlcek).multiplyScalar(iceride ? 0.32 : 1); }
                    });
                    // Iceride bolge / oda balonlari yerine yon tabelalari ve oda levhalari kullanilir
                    etiketler.forEach(function (e) { e.visible = !iceride; });
                    if (tabelaGrubu) { tabelaGrubu.visible = iceride; }
                }

                function yorungeKamera(mod) {
                    var cx = planBoyut.w / 2, cz = planBoyut.h / 2, r = Math.max(planBoyut.w, planBoyut.h);
                    kontrol.target.set(cx, 0, cz);
                    if (mod === 'ust') {
                        kamera.position.set(cx, r * 1.25, cz + 1);
                    } else {
                        kamera.position.set(cx - r * 0.1, r * 0.8, cz + r * 1.0);
                    }
                    kamera.fov = 42;
                    kamera.updateProjectionMatrix();
                    kontrol.update();
                }

                /**
                 * Gezinti baslangic bakisi: goz hizasinda 16 yone isin atilir; bos gorus mesafesi (en fazla 25 m) ile
                 * katin ortasina donukluk birlikte puanlanir. Boylece cam cepheye degil ofisin icine (orn. koridora) bakilir.
                 */
                function enAcikYon(x, goz, z) {
                    var enIyi = null, enYuksek = -Infinity;
                    var ortaX = planBoyut.w / 2 - x, ortaZ = planBoyut.h / 2 - z, ortaU = Math.sqrt(ortaX * ortaX + ortaZ * ortaZ) || 1;
                    for (var a = 0; a < 16; a++) {
                        var yon = new THREE.Vector3(Math.cos(a / 16 * Math.PI * 2), 0, Math.sin(a / 16 * Math.PI * 2));
                        carpismaIsini.set(new THREE.Vector3(x, goz, z), yon);
                        carpismaIsini.far = 100000;
                        var vurus = carpismaIsini.intersectObjects(engeller, false)[0];
                        var uzunluk = Math.min(vurus ? vurus.distance : 100000, 25 * M);
                        var puan = uzunluk + 10 * M * ((yon.x * ortaX + yon.z * ortaZ) / ortaU);
                        if (puan > enYuksek) { enYuksek = puan; enIyi = yon; }
                    }
                    return new THREE.Vector3(x, goz, z).add(enIyi.multiplyScalar(100));
                }

                /** (x, z) cevresinde duvar / cam / masadan en az 0.6 m uzak ilk bos noktayi spiral tarayarak bulur. */
                function bosNokta(x, z) {
                    var kutular = engeller.map(function (m) { return new THREE.Box3().setFromObject(m).expandByScalar(0.6 * M); });
                    function bosMu(px, pz) {
                        var p = new THREE.Vector3(px, 0.72 * M, pz);
                        return px > 10 && pz > 10 && px < planBoyut.w - 10 && pz < planBoyut.h - 10 && !kutular.some(function (k) { return k.containsPoint(p); });
                    }
                    if (bosMu(x, z)) { return { x: x, z: z }; }
                    for (var r = 10; r < Math.max(planBoyut.w, planBoyut.h); r += 10) {
                        for (var a = 0; a < 16; a++) {
                            var px = x + Math.cos(a / 16 * Math.PI * 2) * r, pz = z + Math.sin(a / 16 * Math.PI * 2) * r;
                            if (bosMu(px, pz)) { return { x: px, z: pz }; }
                        }
                    }
                    return { x: x, z: z };
                }

                scope.gorunum = function (mod) {
                    scope.oturuyor = false;
                    if (mod === 'gez') {
                        // Giris tabelasinin 3,5 m onunden, tabelaya ve katin icine bakarak baslar
                        var b = bosNokta(girisNoktasi.x, Math.min(girisNoktasi.z + 3.5 * M, planBoyut.h - 20));
                        gezintiHazirla(b.x, b.z, GOZ_YUKSEKLIK, new THREE.Vector3(girisNoktasi.x, 2.1 * M, girisNoktasi.z));
                        return;
                    }
                    if (yuru && yuru.isLocked) { yuru.unlock(); }
                    scope.mod = mod;
                    kontrol.enabled = true;
                    yorungeKamera(mod);
                    etiketOlcekle();
                };

                /** Gezinti kamerasini konumlar; bakis verilmezse katin ortasina bakar. Kilitleme kullanici tiklayinca. */
                function gezintiHazirla(x, z, goz, bakis) {
                    scope.mod = 'gez';
                    kontrol.enabled = false;
                    kamera.fov = 65;
                    kamera.updateProjectionMatrix();
                    kamera.position.set(x, goz, z);
                    kamera.lookAt(bakis || enAcikYon(x, goz, z));
                    gozYuksekligi = goz;
                    etiketOlcekle();
                }

                /* ------------------------------ Masa karti (gezinti / tam ekran) ------------------------------ */

                function seciliMasaVerisi() {
                    var liste = (scope.plan && scope.plan.MasaListesi) || [];
                    for (var i = 0; i < liste.length; i++) { if (String(liste[i].Id) === String(scope.seciliMasaId)) { return liste[i]; } }
                    return null;
                }

                scope.kartGoster = function () {
                    scope.kartMasa = seciliMasaVerisi();
                    return !!scope.kartMasa && !scope.kartKapali && !scope.kilitli && (scope.mod === 'gez' || scope.tamEkran);
                };
                scope.kartStil = function () { return scope.kartMasa ? masaStili(scope.kartMasa.Durum) : {}; };
                scope.kartIhlaller = function () {
                    if (scope.kartMesaj && scope.kartMesaj.ihlaller) { return scope.kartMesaj.ihlaller; }
                    return ((scope.kartMasa && scope.kartMasa.IhlalListesi) || []).filter(function (i) { return i.Seviye !== 'UYARI'; });
                };
                scope.kartKapat = function () { scope.kartKapali = true; };
                scope.iptalSor = function (deger) { scope.iptalOnay = deger; };
                /** "Rezerve et" veya admin baskasi adina ise "Rezerve et (Elif Yilmaz adina)". */
                scope.rezerveMetni = function () { return scope.adina && scope.adina !== 'adınıza' ? 'Rezerve et (' + scope.adina + ')' : 'Rezerve et'; };

                function sonucIsle(sonuc, basariMetni) {
                    scope.kartBekliyor = false;
                    scope.iptalOnay = false;
                    sonuc = sonuc || {};
                    if (sonuc.Successful) {
                        scope.kartMesaj = { tur: 'basari', metin: basariMetni };
                    } else {
                        scope.kartMesaj = { tur: 'hata', metin: sonuc.Mesaj || 'İşlem yapılamadı.', ihlaller: sonuc.IhlalListesi && sonuc.IhlalListesi.length ? sonuc.IhlalListesi : null };
                    }
                }

                scope.kartRezerve = function () {
                    var masa = scope.kartMasa;
                    scope.kartBekliyor = true;
                    scope.kartMesaj = null;
                    var p = scope.rezerveEt();
                    if (p && p.then) {
                        p.then(function (s) { sonucIsle(s, masa.MasaKodu + ' kodlu masa ' + (scope.adina || 'adınıza') + ' ayrıldı.'); },
                            function () { sonucIsle({ Successful: false }); });
                    } else { scope.kartBekliyor = false; }
                };

                scope.kartIptal = function () {
                    var masa = scope.kartMasa;
                    scope.kartBekliyor = true;
                    scope.kartMesaj = null;
                    var p = scope.iptalEt();
                    if (p && p.then) {
                        p.then(function (s) { sonucIsle(s, masa.MasaKodu + ' rezervasyonu iptal edildi.'); },
                            function () { sonucIsle({ Successful: false }); });
                    } else { scope.kartBekliyor = false; }
                };

                /* ------------------------------ Tam ekran ------------------------------ */

                function tamEkranOgesi() { return document.fullscreenElement || document.webkitFullscreenElement || null; }

                scope.tamEkranDegistir = function () {
                    if (tamEkranOgesi()) {
                        (document.exitFullscreen || document.webkitExitFullscreen).call(document);
                    } else {
                        (kok.requestFullscreen || kok.webkitRequestFullscreen).call(kok);
                    }
                };

                function tamEkranDegisti() {
                    var acik = tamEkranOgesi() === kok;
                    scope.$evalAsync(function () { scope.tamEkran = acik; scope.kartKapali = false; });
                    kok.classList.toggle('tam-ekran', acik);
                    setTimeout(boyutla, 50);
                }

                scope.masadanBak = function () {
                    var s = masaNesneleri[scope.seciliMasaId];
                    if (!s) { return; }
                    var sandalyeDunya = new THREE.Vector3(0, 0, s.sandalyeZ + s.yon * 0.08 * M).applyEuler(s.grup.rotation).add(s.grup.position);
                    var monitorDunya = new THREE.Vector3(0, MASA_YUKSEKLIK + 0.3 * M, -s.yon * s.derinlik).applyEuler(s.grup.rotation).add(s.grup.position);
                    gezintiHazirla(sandalyeDunya.x, sandalyeDunya.z, OTURAN_GOZ, monitorDunya);
                    scope.oturuyor = true;
                };

                scope.gezintiyeBasla = function (olay) {
                    if (olay) { olay.stopPropagation(); }
                    if (yuru) { yuru.lock(); }
                };

                scope.isimleriDegistir = function () {
                    scope.isimler = !scope.isimler;
                    isimEtiketleri.forEach(function (e) { e.visible = scope.isimler; });
                };

                /* ------------------------------ Yurume ------------------------------ */

                var tus = {};
                var gozYuksekligi = GOZ_YUKSEKLIK;
                var carpismaIsini = new THREE.Raycaster();
                var oncekiZaman = performance.now();

                function tusBas(olay) {
                    if (!(yuru && yuru.isLocked)) { return; }
                    tus[olay.code] = true;
                    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(olay.code) >= 0) { olay.preventDefault(); }
                }
                function tusBirak(olay) { tus[olay.code] = false; }

                /** Hareket yonunde engel varsa hareketi iptal eder (duvar, cam, masa). */
                function serbestMi(yon, mesafe) {
                    if (mesafe <= 0) { return true; }
                    var baslangic = kamera.position.clone();
                    var yonV = yon.clone().normalize();
                    for (var i = 0; i < 2; i++) {
                        baslangic.y = i === 0 ? 0.72 * M : 1.1 * M;    // masa ve bel hizasi
                        carpismaIsini.set(baslangic, yonV);
                        carpismaIsini.far = mesafe + CARPISMA_PAYI;
                        if (carpismaIsini.intersectObjects(engeller, false).length) { return false; }
                    }
                    return true;
                }

                function yuruAdim(dt) {
                    if (!(yuru && yuru.isLocked)) { return; }
                    var ileri = (tus.KeyW || tus.ArrowUp ? 1 : 0) - (tus.KeyS || tus.ArrowDown ? 1 : 0);
                    var yan = (tus.KeyD || tus.ArrowRight ? 1 : 0) - (tus.KeyA || tus.ArrowLeft ? 1 : 0);
                    if (!ileri && !yan) { return; }
                    if (scope.oturuyor) { scope.$evalAsync(function () { scope.oturuyor = false; }); gozYuksekligi = GOZ_YUKSEKLIK; }
                    var hiz = (tus.ShiftLeft || tus.ShiftRight ? KOSMA_HIZI : YURUME_HIZI) * dt;

                    var bakis = new THREE.Vector3();
                    kamera.getWorldDirection(bakis);
                    bakis.y = 0; bakis.normalize();
                    var sag = new THREE.Vector3().crossVectors(bakis, new THREE.Vector3(0, 1, 0)).normalize();
                    var adim = bakis.multiplyScalar(ileri).add(sag.multiplyScalar(yan));
                    if (adim.lengthSq() === 0) { return; }
                    adim.normalize().multiplyScalar(hiz);

                    // Duvar boyunca kayabilmek icin x ve z ayri denenir
                    var ax = new THREE.Vector3(adim.x, 0, 0), az = new THREE.Vector3(0, 0, adim.z);
                    if (serbestMi(ax, Math.abs(adim.x))) { kamera.position.x += adim.x; }
                    if (serbestMi(az, Math.abs(adim.z))) { kamera.position.z += adim.z; }
                    kamera.position.x = Math.min(Math.max(kamera.position.x, 5), planBoyut.w - 5);
                    kamera.position.z = Math.min(Math.max(kamera.position.z, 5), planBoyut.h - 5);
                }

                if (yuru) {
                    yuru.addEventListener('lock', function () { scope.$evalAsync(function () { scope.kilitli = true; scope.ipucu = null; }); });
                    yuru.addEventListener('unlock', function () { tus = {}; scope.$evalAsync(function () { scope.kilitli = false; scope.ipucu = null; }); });
                }

                /* ------------------------------ Boyut, cizim dongusu ------------------------------ */

                function boyutla() {
                    var w = sahneKutusu.clientWidth || 600;
                    var h = scope.tamEkran || kok.classList.contains('tam-ekran')
                        ? Math.max(300, $window.innerHeight - aracCubugu.offsetHeight - lejantKutusu.offsetHeight - 44)
                        : Math.max(380, Math.min(640, Math.round(w * 0.62)));
                    renderer.setSize(w, h);
                    kamera.aspect = w / h;
                    kamera.updateProjectionMatrix();
                }

                var sonNisanKontrol = 0;
                function ciz(zaman) {
                    if (yokEdildi) { return; }
                    animasyon = $window.requestAnimationFrame(ciz);
                    var simdi = zaman || performance.now();
                    var dt = Math.min((simdi - oncekiZaman) / 1000, 0.1);
                    oncekiZaman = simdi;

                    if (scope.mod === 'gez') {
                        yuruAdim(dt);
                        kamera.position.y += (gozYuksekligi - kamera.position.y) * 0.2;
                        if (yuru && yuru.isLocked && simdi - sonNisanKontrol > 120) { sonNisanKontrol = simdi; nisanKontrol(); }
                    } else {
                        kontrol.update();
                    }
                    if (seciliIsaret) { seciliIsaret.position.y = 2.3 * M + Math.sin(simdi / 300) * 4; seciliIsaret.visible = scope.mod !== 'gez' || !scope.oturuyor; }
                    renderer.render(sahne, kamera);
                }

                /* ------------------------------ Fare: secim ve ipucu ------------------------------ */

                var isin = new THREE.Raycaster();
                var fare = new THREE.Vector2();
                var basilanNokta = null;

                function masaBul(ekranX, ekranY) {
                    isin.setFromCamera(fare.set(ekranX, ekranY), kamera);
                    isin.far = scope.mod === 'gez' ? 6 * M : Infinity;
                    var bulunan = isin.intersectObjects(tiklanabilir, false)[0];
                    return bulunan ? bulunan.object.userData.masa : null;
                }

                function durumMetni(masa) {
                    return masaStili(masa.Durum).etiket || masa.Durum;
                }

                function ipucuVer(masa, x, y) {
                    scope.$evalAsync(function () {
                        scope.ipucu = masa ? {
                            x: x, y: y, kod: masa.MasaKodu, durum: durumMetni(masa),
                            kisi: masa.Durum === 'DOLU' ? masa.KullananAdSoyad : null
                        } : null;
                    });
                }

                var sonNisanMasa = null;
                function nisanKontrol() {
                    var masa = masaBul(0, 0);
                    if (masa !== sonNisanMasa) { sonNisanMasa = masa; ipucuVer(masa, 0, 0); }
                }

                function fareHareket(olay) {
                    if (scope.mod === 'gez') { return; }
                    var r = renderer.domElement.getBoundingClientRect();
                    var masa = masaBul(((olay.clientX - r.left) / r.width) * 2 - 1, -((olay.clientY - r.top) / r.height) * 2 + 1);
                    renderer.domElement.style.cursor = masa ? 'pointer' : '';
                    ipucuVer(masa, olay.clientX - r.left + 14, olay.clientY - r.top + 14);
                }

                function fareBas(olay) {
                    basilanNokta = { x: olay.clientX, y: olay.clientY };
                    if (scope.mod === 'gez' && yuru && yuru.isLocked) {
                        var masa = masaBul(0, 0);
                        if (masa && !masa.BolgeKapali) {
                            scope.$apply(function () { scope.masaSec({ masaId: masa.Id }); scope.kartKapali = false; });
                            yuru.unlock();     // masa karti acilsin (rezerve et / iptal)
                        }
                    }
                }

                function fareBirak(olay) {
                    if (scope.mod === 'gez') { return; }
                    // Surukleme (dondurme) ise secim yapma
                    if (!basilanNokta || Math.abs(olay.clientX - basilanNokta.x) + Math.abs(olay.clientY - basilanNokta.y) > 5) { return; }
                    var r = renderer.domElement.getBoundingClientRect();
                    var masa = masaBul(((olay.clientX - r.left) / r.width) * 2 - 1, -((olay.clientY - r.top) / r.height) * 2 + 1);
                    if (masa) { scope.$apply(function () { scope.masaSec({ masaId: masa.Id }); }); }
                }

                function fareCik() { if (scope.mod !== 'gez') { ipucuVer(null); } }

                renderer.domElement.addEventListener('pointermove', fareHareket);
                renderer.domElement.addEventListener('pointerdown', fareBas);
                renderer.domElement.addEventListener('pointerup', fareBirak);
                renderer.domElement.addEventListener('pointerleave', fareCik);
                $document.on('keydown', tusBas);
                $document.on('keyup', tusBirak);
                document.addEventListener('fullscreenchange', tamEkranDegisti);
                document.addEventListener('webkitfullscreenchange', tamEkranDegisti);

                var gozlemci = $window.ResizeObserver ? new $window.ResizeObserver(boyutla) : null;
                if (gozlemci) { gozlemci.observe(sahneKutusu); } else { $window.addEventListener('resize', boyutla); }

                /* ------------------------------ Angular baglantilari ------------------------------ */

                var ilkKurulum = true;
                scope.$watch('plan', function (plan) {
                    girisNoktasi = null;
                    kur(plan);
                    if (ilkKurulum && plan) { yorungeKamera('perspektif'); ilkKurulum = false; }
                });
                scope.$watch('seciliMasaId', function () {
                    scope.kartMesaj = null;
                    scope.kartKapali = false;
                    scope.iptalOnay = false;
                    if (katGrubu) { seciliGuncelle(); }
                });

                boyutla();
                ciz();

                scope.$on('$destroy', function () {
                    yokEdildi = true;
                    if (animasyon) { $window.cancelAnimationFrame(animasyon); }
                    if (yuru) { if (yuru.isLocked) { yuru.unlock(); } yuru.dispose(); }
                    if (gozlemci) { gozlemci.disconnect(); } else { $window.removeEventListener('resize', boyutla); }
                    renderer.domElement.removeEventListener('pointermove', fareHareket);
                    renderer.domElement.removeEventListener('pointerdown', fareBas);
                    renderer.domElement.removeEventListener('pointerup', fareBirak);
                    renderer.domElement.removeEventListener('pointerleave', fareCik);
                    $document.off('keydown', tusBas);
                    $document.off('keyup', tusBirak);
                    document.removeEventListener('fullscreenchange', tamEkranDegisti);
                    document.removeEventListener('webkitfullscreenchange', tamEkranDegisti);
                    if (tamEkranOgesi() === kok) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); }
                    kontrol.dispose();
                    if (katGrubu) { temizle(katGrubu); }
                    if (disDunya) { temizle(disDunya); }
                    Object.keys(malzemeOnbellek).forEach(function (k) { malzemeOnbellek[k].dispose(); });
                    Object.keys(doku).forEach(function (k) { doku[k].dispose(); });
                    for (var k in G) { G[k].dispose(); }
                    renderer.dispose();
                    if (renderer.domElement.parentNode) { renderer.domElement.parentNode.removeChild(renderer.domElement); }
                });
            }
        };
    });
