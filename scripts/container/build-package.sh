#!/bin/sh
# Compile on the same glibc distribution as Chromium. Only abuild packaging
# runs in the separate Alpine stage. No musl-linked program enters the image.
set -eu
archive=expat-2.11.0.tar.xz
archive_sha=61e7614b602201c28a189dafee78f5bceaee192bbde46a930752ff09cf5542fa
patch_sha=55350bc82eeb09b0626bda68f590ebdeafc271b064b947e7cbd40e4924df2351
patched_sha=76b460e7dddb0925f6e394e1488b3a69410a3c598d060f6b57be0acc641736eb
printf '%s  %s\n' "$archive_sha" "$archive" "$patch_sha" 1537.patch | sha256sum -c -
tar -xJf "$archive"
patch -d expat-2.11.0 -p2 --fuzz=0 < 1537.patch
printf '%s  %s\n' "$patched_sha" expat-2.11.0/lib/xmlparse.c | sha256sum -c -

export CFLAGS="-O2 -D_FORTIFY_SOURCE=3 -fstack-protector-strong -fstack-clash-protection -fcf-protection"
export LDFLAGS="-Wl,-z,relro,-z,now,-z,noexecstack"
cmake -S expat-2.11.0 -B compiled \
  -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX=/usr \
  -DEXPAT_SHARED_LIBS=ON -DEXPAT_BUILD_TESTS=ON -DEXPAT_BUILD_TOOLS=ON \
  -DEXPAT_BUILD_EXAMPLES=OFF -DEXPAT_BUILD_DOCS=OFF -DEXPAT_BUILD_FUZZERS=OFF
cmake --build compiled --parallel 2
ctest --test-dir compiled --no-tests=error --output-on-failure

doc=/package/usr/share/doc/libexpat1
lib=/package/usr/lib/libexpat.so.1.14.0
mkdir -p "$doc" /package/usr/lib /out
cp -a compiled/libexpat.so.1* /package/usr/lib/
strip --strip-unneeded "$lib"
cp expat-2.11.0/COPYING "$doc/copyright"
cp expat-2.11.0/Changes "$doc/changelog"
cp build-package.sh APKBUILD 1537.patch "$doc/"
cat > "$doc/source-provenance.txt" <<EOF
https://github.com/libexpat/libexpat/releases/download/R_2_11_0/$archive
Source SHA-256 $archive_sha
Model Lab backport of CVE-2026-137992 from upstream PR 1537
https://github.com/libexpat/libexpat/commit/ae1ada35c87169f48202ac37b007c27c92cc5a61.patch
Patch SHA-256 $patch_sha
Patched lib/xmlparse.c SHA-256 $patched_sha
EOF
chmod 0644 "$doc"/*
chmod 0755 "$lib"
cc $CFLAGS $LDFLAGS verify-expat.c -Iexpat-2.11.0/lib -Lcompiled -lexpat -ldl -o /out/verify-expat
readelf -d "$lib" > dynamic.txt
cat dynamic.txt
test "$(awk '/\(NEEDED\)/ {print $NF}' dynamic.txt)" = '[libc.so.6]'
test "$(awk '/\(SONAME\)/ {print $NF}' dynamic.txt)" = '[libexpat.so.1]'
sha256sum "$lib" | sed 's|/package/usr/|/usr/|' > /out/library.sha256
