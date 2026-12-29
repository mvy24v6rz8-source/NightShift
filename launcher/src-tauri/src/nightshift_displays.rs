//! NightShift: the raw facts of each screen on the desktop (size, refresh rate now and at most, which one is
//! Windows' main display). What they mean is decided in `launcher/src/nightshift/displays.js`, where it is tested.

use serde::Serialize;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Display {
    pub name: String,
    pub width: u32,
    pub height: u32,
    /// 0 when Windows does not say (it reports 0 or 1 for "the hardware's default").
    pub refresh_hz: u32,
    /// The highest rate Windows offers at this size; 0 when unknown.
    pub max_refresh_hz: u32,
    pub primary: bool,
}

/// Every screen attached to the desktop. Empty where it cannot be read, and on other systems.
#[tauri::command(async)]
pub fn display_info() -> Vec<Display> {
    read()
}

#[cfg(not(windows))]
fn read() -> Vec<Display> {
    Vec::new()
}

#[cfg(windows)]
fn read() -> Vec<Display> {
    win::read()
}

#[cfg(windows)]
mod win {
    use super::Display;

    /// `DISPLAY_DEVICEW`.
    #[repr(C)]
    #[allow(dead_code)]
    struct DisplayDevice {
        cb: u32,
        device_name: [u16; 32],
        device_string: [u16; 128],
        state_flags: u32,
        device_id: [u16; 128],
        device_key: [u16; 128],
    }

    /// `DEVMODEW`, with the display half of its unions.
    #[repr(C)]
    #[allow(dead_code)]
    struct DevMode {
        device_name: [u16; 32],
        spec_version: u16,
        driver_version: u16,
        size: u16,
        driver_extra: u16,
        fields: u32,
        position_x: i32,
        position_y: i32,
        display_orientation: u32,
        display_fixed_output: u32,
        color: i16,
        duplex: i16,
        y_resolution: i16,
        tt_option: i16,
        collate: i16,
        form_name: [u16; 32],
        log_pixels: u16,
        bits_per_pel: u32,
        pels_width: u32,
        pels_height: u32,
        display_flags: u32,
        display_frequency: u32,
        icm_method: u32,
        icm_intent: u32,
        media_type: u32,
        dither_type: u32,
        reserved1: u32,
        reserved2: u32,
        panning_width: u32,
        panning_height: u32,
    }

    // The sizes Windows documents; a wrong field above stops the build here instead of misreading memory.
    const _: () = assert!(std::mem::size_of::<DisplayDevice>() == 840);
    const _: () = assert!(std::mem::size_of::<DevMode>() == 220);

    /// `LUID`.
    #[repr(C)]
    #[derive(Clone, Copy)]
    #[allow(dead_code)]
    struct Luid {
        low: u32,
        high: i32,
    }

    /// `DISPLAYCONFIG_PATH_SOURCE_INFO`.
    #[repr(C)]
    #[derive(Clone, Copy)]
    #[allow(dead_code)]
    struct PathSource {
        adapter: Luid,
        id: u32,
        mode_index: u32,
        status: u32,
    }

    /// `DISPLAYCONFIG_PATH_TARGET_INFO`.
    #[repr(C)]
    #[derive(Clone, Copy)]
    #[allow(dead_code)]
    struct PathTarget {
        adapter: Luid,
        id: u32,
        mode_index: u32,
        technology: u32,
        rotation: u32,
        scaling: u32,
        refresh_numerator: u32,
        refresh_denominator: u32,
        scan_line_ordering: u32,
        available: i32,
        status: u32,
    }

    /// `DISPLAYCONFIG_PATH_INFO`.
    #[repr(C)]
    #[derive(Clone, Copy)]
    #[allow(dead_code)]
    struct PathInfo {
        source: PathSource,
        target: PathTarget,
        flags: u32,
    }

    /// `DISPLAYCONFIG_MODE_INFO`; its union is only made room for (48 bytes, aligned as its 64-bit member).
    #[repr(C)]
    #[derive(Clone, Copy)]
    #[allow(dead_code)]
    struct ModeInfo {
        info_type: u32,
        id: u32,
        adapter: Luid,
        mode: [u64; 6],
    }

    /// `DISPLAYCONFIG_DEVICE_INFO_HEADER`.
    #[repr(C)]
    #[allow(dead_code)]
    struct DeviceInfoHeader {
        kind: u32,
        size: u32,
        adapter: Luid,
        id: u32,
    }

    /// `DISPLAYCONFIG_SOURCE_DEVICE_NAME`.
    #[repr(C)]
    #[allow(dead_code)]
    struct SourceName {
        header: DeviceInfoHeader,
        gdi_name: [u16; 32],
    }

    /// `DISPLAYCONFIG_TARGET_DEVICE_NAME`.
    #[repr(C)]
    #[allow(dead_code)]
    struct TargetName {
        header: DeviceInfoHeader,
        flags: u32,
        technology: u32,
        edid_manufacturer: u16,
        edid_product: u16,
        connector_instance: u32,
        friendly_name: [u16; 64],
        device_path: [u16; 128],
    }

    const _: () = assert!(std::mem::size_of::<PathInfo>() == 72);
    const _: () = assert!(std::mem::size_of::<ModeInfo>() == 64);
    const _: () = assert!(std::mem::size_of::<SourceName>() == 84);
    const _: () = assert!(std::mem::size_of::<TargetName>() == 420);

    const ONLY_ACTIVE_PATHS: u32 = 0x2;
    const GET_SOURCE_NAME: u32 = 1;
    const GET_TARGET_NAME: u32 = 2;

    const ATTACHED_TO_DESKTOP: u32 = 0x1;
    const PRIMARY_DEVICE: u32 = 0x4;
    const MIRRORING_DRIVER: u32 = 0x8;
    const ENUM_CURRENT_SETTINGS: u32 = u32::MAX;
    /// No adapter and no screen has this many; it only keeps a misbehaving driver from looping for ever.
    const MOST: u32 = 4096;

    #[link(name = "user32")]
    unsafe extern "system" {
        fn EnumDisplayDevicesW(device: *const u16, index: u32, out: *mut DisplayDevice, flags: u32) -> i32;
        fn EnumDisplaySettingsW(device: *const u16, mode: u32, out: *mut DevMode) -> i32;
        fn GetDisplayConfigBufferSizes(flags: u32, paths: *mut u32, modes: *mut u32) -> i32;
        fn QueryDisplayConfig(
            flags: u32,
            paths: *mut u32,
            path_array: *mut PathInfo,
            modes: *mut u32,
            mode_array: *mut ModeInfo,
            topology: *mut u32,
        ) -> i32;
        fn DisplayConfigGetDeviceInfo(packet: *mut DeviceInfoHeader) -> i32;
    }

    fn device(name: *const u16, index: u32) -> Option<DisplayDevice> {
        // SAFETY: DisplayDevice is plain data for which all zeroes is a valid value.
        let mut out: DisplayDevice = unsafe { std::mem::zeroed() };
        out.cb = std::mem::size_of::<DisplayDevice>() as u32;
        // SAFETY: `name` is null or a NUL-terminated buffer that outlives the call, and `out` is a
        // DISPLAY_DEVICEW of the size given in `cb`.
        (unsafe { EnumDisplayDevicesW(name, index, &mut out, 0) } != 0).then_some(out)
    }

    fn mode(name: *const u16, index: u32) -> Option<DevMode> {
        // SAFETY: DevMode is plain data for which all zeroes is a valid value.
        let mut out: DevMode = unsafe { std::mem::zeroed() };
        out.size = std::mem::size_of::<DevMode>() as u16;
        // SAFETY: `name` is a NUL-terminated buffer that outlives the call, and `out` is a DEVMODEW of the
        // size given in `size`.
        (unsafe { EnumDisplaySettingsW(name, index, &mut out) } != 0).then_some(out)
    }

    fn text(buffer: &[u16]) -> String {
        let end = buffer.iter().position(|&c| c == 0).unwrap_or(buffer.len());
        String::from_utf16_lossy(&buffer[..end]).trim().to_owned()
    }

    /// The names screens are sold under ("DELL AW2726DM"), each with the name Windows gives its output
    /// (`\\.\DISPLAY1`). Empty when Windows does not say: the names of `EnumDisplayDevicesW` do then.
    fn friendly_names() -> Vec<(String, String)> {
        let (mut paths, mut modes) = (0u32, 0u32);
        // SAFETY: two numbers to write to.
        if unsafe { GetDisplayConfigBufferSizes(ONLY_ACTIVE_PATHS, &mut paths, &mut modes) } != 0 || paths == 0 {
            return Vec::new();
        }
        // SAFETY: both are plain data for which all zeroes is a valid value.
        let (no_path, no_mode): (PathInfo, ModeInfo) = unsafe { (std::mem::zeroed(), std::mem::zeroed()) };
        let mut path_array = vec![no_path; paths as usize];
        let mut mode_array = vec![no_mode; modes as usize];
        // SAFETY: each array is as long as the number passed with it, and no topology is asked for with
        // active paths alone.
        let asked = unsafe {
            QueryDisplayConfig(
                ONLY_ACTIVE_PATHS,
                &mut paths,
                path_array.as_mut_ptr(),
                &mut modes,
                mode_array.as_mut_ptr(),
                std::ptr::null_mut(),
            )
        };
        if asked != 0 {
            return Vec::new();
        }
        path_array.truncate(paths as usize);
        let mut names = Vec::new();
        for path in &path_array {
            // SAFETY: both are plain data for which all zeroes is a valid value.
            let (mut source, mut target): (SourceName, TargetName) = unsafe { (std::mem::zeroed(), std::mem::zeroed()) };
            source.header = DeviceInfoHeader {
                kind: GET_SOURCE_NAME,
                size: std::mem::size_of::<SourceName>() as u32,
                adapter: path.source.adapter,
                id: path.source.id,
            };
            target.header = DeviceInfoHeader {
                kind: GET_TARGET_NAME,
                size: std::mem::size_of::<TargetName>() as u32,
                adapter: path.target.adapter,
                id: path.target.id,
            };
            // SAFETY: each packet begins with its header and is as large as that header says.
            let found = unsafe {
                DisplayConfigGetDeviceInfo(std::ptr::from_mut(&mut source).cast::<DeviceInfoHeader>()) == 0
                    && DisplayConfigGetDeviceInfo(std::ptr::from_mut(&mut target).cast::<DeviceInfoHeader>()) == 0
            };
            if !found {
                continue;
            }
            let name = text(&target.friendly_name);
            if !name.is_empty() {
                names.push((text(&source.gdi_name), name));
            }
        }
        names
    }

    pub(super) fn read() -> Vec<Display> {
        let friendly = friendly_names();
        let mut displays = Vec::new();
        for index in 0..MOST {
            let Some(adapter) = device(std::ptr::null(), index) else { break };
            if adapter.state_flags & ATTACHED_TO_DESKTOP == 0 || adapter.state_flags & MIRRORING_DRIVER != 0 {
                continue;
            }
            let name = adapter.device_name.as_ptr();
            let Some(now) = mode(name, ENUM_CURRENT_SETTINGS) else { continue };
            if now.pels_width == 0 || now.pels_height == 0 {
                continue;
            }
            let mut most: u32 = 0;
            for listed in 0..MOST {
                let Some(other) = mode(name, listed) else { break };
                if other.pels_width == now.pels_width && other.pels_height == now.pels_height {
                    most = most.max(other.display_frequency);
                }
            }
            let refresh = if now.display_frequency > 1 { now.display_frequency } else { 0 };
            let output = text(&adapter.device_name);
            let monitor = friendly
                .iter()
                .find(|(gdi, _)| gdi.eq_ignore_ascii_case(&output))
                .map(|(_, label)| label.clone())
                .or_else(|| device(name, 0).map(|monitor| text(&monitor.device_string)))
                .filter(|label| !label.is_empty());
            let number = displays.len() + 1;
            displays.push(Display {
                name: monitor.unwrap_or_else(|| format!("Display {number}")),
                width: now.pels_width,
                height: now.pels_height,
                refresh_hz: refresh,
                max_refresh_hz: if most > 1 { most.max(refresh) } else { refresh },
                primary: adapter.state_flags & PRIMARY_DEVICE != 0,
            });
        }
        displays
    }
}
