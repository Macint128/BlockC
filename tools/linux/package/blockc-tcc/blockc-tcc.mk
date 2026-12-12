################################################################################
# Native i386 TinyCC. Build libtcc1 with the cross GCC, not target tcc on the host.
################################################################################
BLOCKC_TCC_VERSION = 0.9.27
BLOCKC_TCC_SOURCE = tcc-$(BLOCKC_TCC_VERSION).tar.bz2
BLOCKC_TCC_SITE = https://download-mirror.savannah.gnu.org/releases/tinycc
BLOCKC_TCC_LICENSE = LGPL-2.1+
BLOCKC_TCC_LICENSE_FILES = COPYING
BLOCKC_TCC_INSTALL_STAGING = YES
BLOCKC_TCC_DEPENDENCIES = toolchain

define BLOCKC_TCC_CONFIGURE_CMDS
	cd $(@D) && $(TARGET_CONFIGURE_OPTS) ./configure \
		--prefix=/usr --cpu=i386 --config-musl --enable-static \
		--cc=gcc --ar=ar \
		--cross-prefix="$(TARGET_CROSS)" \
		--extra-cflags="$(TARGET_CFLAGS)" \
		--extra-ldflags="$(TARGET_LDFLAGS)" \
		--tccdir=/usr/lib/tcc \
		--sysincludepaths=/usr/lib/tcc/include:/usr/include \
		--libpaths=/usr/lib:/lib --crtprefix=/usr/lib \
		--elfinterp=/lib/ld-musl-i386.so.1
endef

define BLOCKC_TCC_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(MAKE) -C $(@D) i386-libtcc1-usegcc=yes \
		tcc libtcc.a libtcc1.a
endef

define BLOCKC_TCC_INSTALL_STAGING_CMDS
	$(TARGET_MAKE_ENV) $(MAKE) -C $(@D) DESTDIR="$(STAGING_DIR)" install
endef

define BLOCKC_TCC_INSTALL_TARGET_CMDS
	$(TARGET_MAKE_ENV) $(MAKE) -C $(@D) DESTDIR="$(TARGET_DIR)" install
endef

$(eval $(generic-package))
