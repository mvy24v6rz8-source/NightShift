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

    pub(super) fn read() -> Vec<Display> {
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
            let monitor = device(name, 0).map(|monitor| text(&monitor.device_string)).filter(|label| !label.is_empty());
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
