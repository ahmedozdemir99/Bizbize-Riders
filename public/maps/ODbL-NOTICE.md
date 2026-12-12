# Turkish district boundaries

Copyright OpenStreetMap contributors, distributed under the Open Data Commons Open Database License (ODbL) 1.0: https://opendatacommons.org/licenses/odbl/1-0/

Data source: TürkiyeMap's derived, full-resolution district dataset, based on geoBoundaries TUR ADM2 and OpenStreetMap. Methodology and source download: https://turkiyemap.org/en/methodology · https://turkiyemap.org/veri/ilce_sinir_osm.geojson

The corresponding derived district database is distributed here under the same license: tr-districts-v1.json.gz (gzip-compressed UTF-8 JSON). Geometries were simplified (GDAL 0.00024 degrees), quantized to 1e-5 degrees, and the spelling of Rize Merkez was normalized. Each entry contains [district code, name, bbox in 1e-5 degrees, polygons]. Each polygon contains rings; each ring stores flattened [longitude delta, latitude delta] pairs from zero. This data license applies to the district database, not the Riders application.

Approximate, unofficial boundaries; not suitable for legal or navigation safety conclusions. OpenStreetMap attribution: https://www.openstreetmap.org/copyright

Rebuild: download the linked GeoJSON, run `ogr2ogr -f GeoJSON simplified.json original.geojson -simplify 0.00024 -lco COORDINATE_PRECISION=5`, then `python3 scripts/build-riders-districts.py simplified.json public/maps/tr-districts-v1.json.gz`.
