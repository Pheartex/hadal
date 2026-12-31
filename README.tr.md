# HADAL

Denizin yüzeyinden 10.935 metreye inen, kaydırmayla ilerleyen gerçek zamanlı bir 3D site. Sıfırdan yazıldı.

## Aç

- **`HADAL-BASLAT.bat`**: çift tıkla. Yerel sunucuyu başlatır ve siteyi tarayıcıda açar. Kapatmak için pencereyi kapat.
- **`HADAL.html`**: sitenin tamamı tek dosyada. Sunucu, Node ya da internet gerekmez.

## Kumanda

| | |
|---|---|
| Kaydır | Dalış |
| Fareyi hareket ettir | Lambayı, feneri, güneşi yönelt; tortuyu dağıt |
| Basılı tut ya da `L` | Lambayı söndür |
| Tıkla | Hendekte sonar sinyali, camda içeri gir |
| Sağ alttaki bardak | Üstüne çiz |
| `Esc` | Açık ekranı kapat |

## Değiştirmek için

- Metinler (İngilizce ve Türkçe) ve **iletişim adresi**: `src/ui/copy.js` (`MAIL`)
- Duraklar ve derinlikler: `src/data/timeline.js`. Kamera ve araç yolu: `src/core/Rig.js`
- 3D modeller Blender'da kodla üretilir: `blender/*.py`, `npm run models`
- `npm run dev` geliştirme sunucusu, `npm run build` hem `dist/` hem `HADAL.html` üretir

## Yapı

- `src/render`: kendi HDR hattı. Bütün malzemeler aynı su modelini kullanır: ışık soğurma, sis, tek gölge haritası, hacimsel ışık.
- `src/scenes`: her bölüm bir dosya. Dokuların hepsi açılışta GPU'da üretilir, resim dosyası indirilmez.
- `src/core`: kaydırma, kamera, ses, yükseliş. Kalite, ölçülen GPU süresine göre kendini ayarlar.
