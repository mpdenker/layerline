// Slide-on GoPro handlebar collar. Origin is the bar center. Bar axis is X. Z is up.
bar_diameter_mm = 32;
plate_width_mm = 36;
arm_height_mm = 18;
r_in = bar_diameter_mm / 2 + 0.6;
wall = 2.7;
width = 12;
plate_t = 3;
plate_d = 14;

module collar() {
  rotate([0, 90, 0])
    difference() {
      cylinder(h = width, r = r_in + wall, center = true, $fn = 64);
      cylinder(h = width + 2, r = r_in, center = true, $fn = 64);
    }
}

module arm() {
  translate([0, 0, r_in + wall + arm_height_mm / 2])
    cube([12, 7, arm_height_mm], center = true);
}

module plate() {
  translate([0, 0, r_in + wall + arm_height_mm + plate_t / 2])
    cube([plate_width_mm, plate_d, plate_t], center = true);
}

module prongs() {
  for (x = [-11, 0, 11])
    translate([x * plate_width_mm / 36, plate_d / 2 + 2.2, r_in + wall + arm_height_mm + plate_t])
      cube([3, 7.5, 10], center = true);
}

collar();
arm();
plate();
prongs();
